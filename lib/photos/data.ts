import 'server-only';
import { and, asc, eq, inArray, isNull, lt, notInArray, sql, sum } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { photos, recipes, type Photo } from '@/db/schema';

/** A cover and up to ten more. */
export const MAX_PHOTOS = 11;
/** Generous for a family; stops one account filling the store. */
export const USER_PHOTO_QUOTA_BYTES = 500 * 1024 * 1024;

export interface PhotoView {
  id: string;
  url: string;
  width: number;
  height: number;
}

const VIEW = { id: photos.id, url: photos.url, width: photos.width, height: photos.height };

export async function usedPhotoBytes(db: Db, userId: string): Promise<number> {
  const [row] = await db
    .select({ total: sum(photos.bytes) })
    .from(photos)
    .where(eq(photos.ownerId, userId));
  return Number(row?.total ?? 0);
}

export async function addUploadedPhoto(
  db: Db,
  values: {
    ownerId: string;
    storageKey: string;
    url: string;
    width: number;
    height: number;
    bytes: number;
  }
): Promise<PhotoView> {
  const [row] = await db.insert(photos).values(values).returning(VIEW);
  return row;
}

export async function recipePhotos(db: Db, recipeId: string): Promise<PhotoView[]> {
  return db
    .select(VIEW)
    .from(photos)
    .where(eq(photos.recipeId, recipeId))
    .orderBy(asc(photos.position));
}

/** Each recipe's cover photo (position 0), for cards. */
export async function coverPhotos(db: Db, recipeIds: string[]): Promise<Map<string, PhotoView>> {
  if (recipeIds.length === 0) return new Map();
  const rows = await db
    .select({ ...VIEW, recipeId: photos.recipeId, position: photos.position })
    .from(photos)
    .where(inArray(photos.recipeId, recipeIds))
    .orderBy(asc(photos.position));
  const covers = new Map<string, PhotoView>();
  for (const { recipeId, position: _position, ...view } of rows) {
    if (recipeId && !covers.has(recipeId)) covers.set(recipeId, view);
  }
  return covers;
}

export class PhotoNotAttachable extends Error {}

/** Already on this recipe, or an unattached upload by the actor. */
function attachableBy(recipeId: string, actorId: string) {
  return sql`(${photos.recipeId} = ${recipeId} or (${photos.recipeId} is null and ${photos.ownerId} = ${actorId}))`;
}

/**
 * Inside the recipe save's transaction: makes `photoIds`, in this order, the
 * recipe's photos. Each must be either already on this recipe or an
 * unattached upload by `actorId`; anything else (someone else's upload, a
 * photo on another recipe, an unknown id) refuses the whole save. Photos the
 * recipe had and no longer lists are deleted; their URLs are returned so the
 * caller frees the files once the transaction has committed.
 */
export async function setRecipePhotos(
  tx: Db,
  { recipeId, actorId, photoIds }: { recipeId: string; actorId: string; photoIds: string[] }
): Promise<string[]> {
  const ids = [...new Set(photoIds)];
  if (ids.length !== photoIds.length || ids.length > MAX_PHOTOS) throw new PhotoNotAttachable();
  if (ids.length > 0) {
    const usable = await tx
      .select({ id: photos.id })
      .from(photos)
      .where(and(inArray(photos.id, ids), attachableBy(recipeId, actorId)));
    if (usable.length !== ids.length) throw new PhotoNotAttachable();
    for (const [position, id] of ids.entries()) {
      // The check above isn't a lock: re-check in the write itself, so a photo
      // swept (or handed back) in between refuses the save instead of vanishing.
      const updated = await tx
        .update(photos)
        .set({ recipeId, position })
        .where(and(eq(photos.id, id), attachableBy(recipeId, actorId)))
        .returning({ id: photos.id });
      if (updated.length !== 1) throw new PhotoNotAttachable();
    }
  }
  const dropped = await tx
    .delete(photos)
    .where(
      ids.length
        ? and(eq(photos.recipeId, recipeId), notInArray(photos.id, ids))
        : eq(photos.recipeId, recipeId)
    )
    .returning({ url: photos.url });
  return dropped.map((row) => row.url);
}

/** The files of every photo on these recipes, collected before the recipes are deleted. */
export async function photoUrlsOfRecipes(db: Db, recipeIds: string[]): Promise<string[]> {
  if (recipeIds.length === 0) return [];
  const rows = await db
    .select({ url: photos.url })
    .from(photos)
    .where(inArray(photos.recipeId, recipeIds));
  return rows.map((row) => row.url);
}

export async function photoUrlsOfCookbook(db: Db, cookbookId: string): Promise<string[]> {
  const rows = await db
    .select({ url: photos.url })
    .from(photos)
    .innerJoin(recipes, eq(recipes.id, photos.recipeId))
    .where(eq(recipes.cookbookId, cookbookId));
  return rows.map((row) => row.url);
}

/**
 * Hands back an upload no save took (the form was cancelled or the photo
 * removed before saving): only the uploader's own, only while unattached.
 * Answers the freed file's URL, or null.
 */
export async function releaseUnattachedPhoto(
  db: Db,
  photoId: string,
  userId: string
): Promise<string | null> {
  const [row] = await db
    .delete(photos)
    .where(and(eq(photos.id, photoId), eq(photos.ownerId, userId), isNull(photos.recipeId)))
    .returning({ url: photos.url });
  return row?.url ?? null;
}

/**
 * Uploads no save took are swept once they are this old (COOK-25). A week,
 * not a day: a recipe form left open overnight on a phone must still save.
 */
export const UNATTACHED_PHOTO_TTL_MS = 7 * 24 * 60 * 60 * 1000;
/** Most uploads swept in one run; the rest wait for the next. */
export const SWEEP_BATCH = 500;

/**
 * Deletes uploads that were never saved onto a recipe (a closed tab, a crash)
 * once they are older than `UNATTACHED_PHOTO_TTL_MS`, oldest first, at most
 * `limit`. One conditional statement: the outer WHERE repeats both conditions,
 * so a row a recipe save attached meanwhile is re-checked under its row lock
 * and kept. Answers the deleted rows' URLs; the caller frees those files, and
 * only those, after this has committed.
 */
export async function sweepUnattachedPhotos(
  db: Db,
  { now = new Date(), limit = SWEEP_BATCH }: { now?: Date; limit?: number } = {}
): Promise<string[]> {
  const cutoff = new Date(now.getTime() - UNATTACHED_PHOTO_TTL_MS);
  const stale = and(isNull(photos.recipeId), lt(photos.createdAt, cutoff));
  const oldest = db
    .select({ id: photos.id })
    .from(photos)
    .where(stale)
    .orderBy(asc(photos.createdAt))
    .limit(limit);
  const rows = await db
    .delete(photos)
    .where(and(inArray(photos.id, oldest), stale))
    .returning({ url: photos.url });
  return rows.map((row) => row.url);
}

export type { Photo };
