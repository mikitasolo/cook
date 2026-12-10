import 'server-only';
import { and, asc, eq, inArray, isNull, lt, notInArray, or, sum, type SQL } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { cookbooks, cookLogs, photos, recipes, users, type Photo } from '@/db/schema';
import { MAX_LOG_PHOTOS } from '@/lib/cookLog/input';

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

/** A photo's stored file and what a copy of it needs to record. */
export interface PhotoFile {
  id: string;
  url: string;
  width: number;
  height: number;
  bytes: number;
}

/** The recipe's own photos (not its log entries'), in order, with their files. */
export async function recipePhotoFiles(db: Db, recipeId: string): Promise<PhotoFile[]> {
  return db
    .select({ ...VIEW, bytes: photos.bytes })
    .from(photos)
    .where(eq(photos.recipeId, recipeId))
    .orderBy(asc(photos.position));
}

/**
 * Inside a transaction that adds photos and then re-checks the quota: locks
 * the person's row, so a second such transaction waits and then counts this
 * one's photos (a plain re-check can't see another's uncommitted rows).
 */
export async function lockPhotoQuota(tx: Db, userId: string): Promise<void> {
  await tx.select({ id: users.id }).from(users).where(eq(users.id, userId)).for('update');
}

/**
 * Inside a recipe copy's transaction: records files already copied into the
 * store as `ownerId`'s photos on the new recipe, in this order (the first is
 * the cover). Each row has its own file, so deleting either recipe frees only
 * its own.
 */
export async function addCopiedPhotos(
  tx: Db,
  recipeId: string,
  ownerId: string,
  files: { storageKey: string; url: string; width: number; height: number; bytes: number }[]
): Promise<void> {
  if (files.length === 0) return;
  await tx.insert(photos).values(
    files.map(({ storageKey, url, width, height, bytes }, position) => ({
      ownerId,
      recipeId,
      position,
      storageKey,
      url,
      width,
      height,
      bytes,
    }))
  );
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

/** Each log entry's photos, in order, keyed by entry id (the cook log history). */
export async function logPhotos(db: Db, logIds: string[]): Promise<Map<string, PhotoView[]>> {
  const byLog = new Map<string, PhotoView[]>();
  if (logIds.length === 0) return byLog;
  const rows = await db
    .select({ ...VIEW, cookLogId: photos.cookLogId })
    .from(photos)
    .where(inArray(photos.cookLogId, logIds))
    .orderBy(asc(photos.position));
  for (const { cookLogId, ...view } of rows) {
    if (cookLogId) byLog.set(cookLogId, [...(byLog.get(cookLogId) ?? []), view]);
  }
  return byLog;
}

export class PhotoNotAttachable extends Error {}

/** What a photo is attached to: a recipe or a cook log entry, never both (CHECK). */
type Parent = { recipeId: string } | { cookLogId: string };

/** On neither a recipe nor a log entry: an upload no save has taken yet. */
const UNATTACHED = and(isNull(photos.recipeId), isNull(photos.cookLogId)) as SQL;

function onParent(parent: Parent) {
  return 'recipeId' in parent
    ? eq(photos.recipeId, parent.recipeId)
    : eq(photos.cookLogId, parent.cookLogId);
}

/** Already on this parent, or an unattached upload by the actor. */
function attachableBy(parent: Parent, actorId: string) {
  return or(onParent(parent), and(UNATTACHED, eq(photos.ownerId, actorId)));
}

/**
 * Inside the save's transaction: makes `photoIds`, in this order, the
 * parent's photos. Each must be either already on this parent or an
 * unattached upload by `actorId`; anything else (someone else's upload, a
 * photo on another recipe or entry, an unknown id) refuses the whole save.
 * Photos the parent had and no longer lists are deleted; their URLs are
 * returned so the caller frees the files once the transaction has committed.
 */
async function setPhotos(
  tx: Db,
  parent: Parent,
  actorId: string,
  photoIds: string[],
  max: number
): Promise<string[]> {
  const ids = [...new Set(photoIds)];
  if (ids.length !== photoIds.length || ids.length > max) throw new PhotoNotAttachable();
  if (ids.length > 0) {
    const usable = await tx
      .select({ id: photos.id })
      .from(photos)
      .where(and(inArray(photos.id, ids), attachableBy(parent, actorId)));
    if (usable.length !== ids.length) throw new PhotoNotAttachable();
    for (const [position, id] of ids.entries()) {
      // The check above isn't a lock: re-check in the write itself, so a photo
      // swept (or handed back) in between refuses the save instead of vanishing.
      const updated = await tx
        .update(photos)
        .set({ ...parent, position })
        .where(and(eq(photos.id, id), attachableBy(parent, actorId)))
        .returning({ id: photos.id });
      if (updated.length !== 1) throw new PhotoNotAttachable();
    }
  }
  const dropped = await tx
    .delete(photos)
    .where(ids.length ? and(onParent(parent), notInArray(photos.id, ids)) : onParent(parent))
    .returning({ url: photos.url });
  return dropped.map((row) => row.url);
}

/** A recipe's photos (the first is the cover), up to `MAX_PHOTOS`. See `setPhotos`. */
export function setRecipePhotos(
  tx: Db,
  { recipeId, actorId, photoIds }: { recipeId: string; actorId: string; photoIds: string[] }
): Promise<string[]> {
  return setPhotos(tx, { recipeId }, actorId, photoIds, MAX_PHOTOS);
}

/**
 * A cook log entry's photos, up to `MAX_LOG_PHOTOS`. See `setPhotos`. The
 * caller has already checked that the actor may edit the entry
 * (`canChangeLog`) and, for an existing entry, holds its lock (`lockCookLog`).
 */
export function setLogPhotos(
  tx: Db,
  { cookLogId, actorId, photoIds }: { cookLogId: string; actorId: string; photoIds: string[] }
): Promise<string[]> {
  return setPhotos(tx, { cookLogId }, actorId, photoIds, MAX_LOG_PHOTOS);
}

/*
 * Deleting frees files after commit, so their URLs are collected first, inside
 * the deleting transaction, after locking every row whose deletion cascades to
 * photos. A save that attaches a photo either commits before the lock (and its
 * photo is collected) or waits behind it (and then finds its parent gone): no
 * photo can be attached between the collecting and the cascade, so no file is
 * left in the store without a row.
 */

/** Locks a log entry for a save or a delete; false when it's gone. */
export async function lockCookLog(tx: Db, logId: string): Promise<boolean> {
  const rows = await tx
    .select({ id: cookLogs.id })
    .from(cookLogs)
    .where(eq(cookLogs.id, logId))
    .for('update');
  return rows.length === 1;
}

/** In the deleting transaction: locks the entry, answers its photos' files. */
export async function lockPhotoUrlsOfLog(tx: Db, logId: string): Promise<string[]> {
  await lockCookLog(tx, logId);
  const rows = await tx.select({ url: photos.url }).from(photos).where(eq(photos.cookLogId, logId));
  return rows.map((row) => row.url);
}

/**
 * In the deleting transaction: locks these recipes and their log entries,
 * answers the files of every photo on them or on their entries.
 */
export async function lockPhotoUrlsOfRecipes(tx: Db, recipeIds: string[]): Promise<string[]> {
  if (recipeIds.length === 0) return [];
  await tx
    .select({ id: recipes.id })
    .from(recipes)
    .where(inArray(recipes.id, recipeIds))
    .for('update');
  const logs = await tx
    .select({ id: cookLogs.id })
    .from(cookLogs)
    .where(inArray(cookLogs.recipeId, recipeIds))
    .for('update');
  const logIds = logs.map((log) => log.id);
  const rows = await tx
    .select({ url: photos.url })
    .from(photos)
    .where(
      logIds.length
        ? or(inArray(photos.recipeId, recipeIds), inArray(photos.cookLogId, logIds))
        : inArray(photos.recipeId, recipeIds)
    );
  return rows.map((row) => row.url);
}

/** In the deleting transaction: locks the cookbook and everything in it, answers its photos' files. */
export async function lockPhotoUrlsOfCookbook(tx: Db, cookbookId: string): Promise<string[]> {
  await tx
    .select({ id: cookbooks.id })
    .from(cookbooks)
    .where(eq(cookbooks.id, cookbookId))
    .for('update');
  const rows = await tx
    .select({ id: recipes.id })
    .from(recipes)
    .where(eq(recipes.cookbookId, cookbookId));
  return lockPhotoUrlsOfRecipes(
    tx,
    rows.map((row) => row.id)
  );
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
    .where(and(eq(photos.id, photoId), eq(photos.ownerId, userId), UNATTACHED))
    .returning({ url: photos.url });
  return row?.url ?? null;
}

/**
 * In the account-deleting transaction: deletes every upload of `userId` that
 * is on neither a recipe nor a log entry, and answers their files. One
 * conditional statement, so an upload a save attached meanwhile is re-checked
 * under its row lock and kept (it stays with what it's on).
 */
export async function deleteUnattachedPhotosOf(tx: Db, userId: string): Promise<string[]> {
  const rows = await tx
    .delete(photos)
    .where(and(eq(photos.ownerId, userId), UNATTACHED))
    .returning({ url: photos.url });
  return rows.map((row) => row.url);
}

/**
 * Uploads no save took are swept once they are this old (COOK-25). A week,
 * not a day: a recipe form left open overnight on a phone must still save.
 */
export const UNATTACHED_PHOTO_TTL_MS = 7 * 24 * 60 * 60 * 1000;
/** Most uploads swept in one run; the rest wait for the next. */
export const SWEEP_BATCH = 500;

/**
 * Deletes uploads that were never saved onto a recipe or a log entry (a closed tab, a crash)
 * once they are older than `UNATTACHED_PHOTO_TTL_MS`, oldest first, at most
 * `limit`. One conditional statement: the outer WHERE repeats both conditions,
 * so a row a save attached meanwhile is re-checked under its row lock
 * and kept. Answers the deleted rows' URLs; the caller frees those files, and
 * only those, after this has committed.
 */
export async function sweepUnattachedPhotos(
  db: Db,
  { now = new Date(), limit = SWEEP_BATCH }: { now?: Date; limit?: number } = {}
): Promise<string[]> {
  const cutoff = new Date(now.getTime() - UNATTACHED_PHOTO_TTL_MS);
  // Unattached means on neither a recipe nor a log entry (COOK-26).
  const stale = and(UNATTACHED, lt(photos.createdAt, cutoff));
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
