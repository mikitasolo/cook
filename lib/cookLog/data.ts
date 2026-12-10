import 'server-only';
import { avg, count, desc, eq, inArray, max } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { cookLogs, users, type CookLog } from '@/db/schema';
import type { CookbookRole } from '@/lib/access';
import { logPhotos, type PhotoView } from '@/lib/photos/data';

export interface CookLogEntry {
  id: string;
  cookedOn: string;
  rating: number | null;
  notes: string | null;
  /** Display name, or null when the cook's account is gone. Never an email. */
  cookName: string | null;
  mine: boolean;
  /** How it came out: up to MAX_LOG_PHOTOS, shown to anyone who can open the cookbook. */
  photos: PhotoView[];
}

export interface CookStats {
  timesCooked: number;
  lastCookedOn: string | null;
  /** Mean of the rated entries, one decimal; null when none is rated. */
  averageRating: number | null;
  ratingCount: number;
}

export async function listCookLog(
  db: Db,
  recipeId: string,
  viewerId: string
): Promise<CookLogEntry[]> {
  const rows = await db
    .select({
      id: cookLogs.id,
      cookedOn: cookLogs.cookedOn,
      rating: cookLogs.rating,
      notes: cookLogs.notes,
      userId: cookLogs.userId,
      cookName: users.name,
    })
    .from(cookLogs)
    .leftJoin(users, eq(users.id, cookLogs.userId))
    .where(eq(cookLogs.recipeId, recipeId))
    .orderBy(desc(cookLogs.cookedOn), desc(cookLogs.createdAt));
  const photos = await logPhotos(
    db,
    rows.map((row) => row.id)
  );
  return rows.map(({ userId, ...row }) => ({
    ...row,
    mine: userId === viewerId,
    photos: photos.get(row.id) ?? [],
  }));
}

/** Stats for many recipes at once (cards), keyed by recipe id. */
export async function cookStats(db: Db, recipeIds: string[]): Promise<Map<string, CookStats>> {
  if (recipeIds.length === 0) return new Map();
  const rows = await db
    .select({
      recipeId: cookLogs.recipeId,
      timesCooked: count(),
      lastCookedOn: max(cookLogs.cookedOn),
      averageRating: avg(cookLogs.rating),
      ratingCount: count(cookLogs.rating),
    })
    .from(cookLogs)
    .where(inArray(cookLogs.recipeId, recipeIds))
    .groupBy(cookLogs.recipeId);
  return new Map(
    rows.map((row) => [
      row.recipeId,
      {
        timesCooked: row.timesCooked,
        lastCookedOn: row.lastCookedOn,
        averageRating:
          row.averageRating == null ? null : Math.round(Number(row.averageRating) * 10) / 10,
        ratingCount: row.ratingCount,
      },
    ])
  );
}

export const NO_STATS: CookStats = {
  timesCooked: 0,
  lastCookedOn: null,
  averageRating: null,
  ratingCount: 0,
};

export async function getCookLog(db: Db, logId: string): Promise<CookLog | null> {
  const [row] = await db.select().from(cookLogs).where(eq(cookLogs.id, logId)).limit(1);
  return row ?? null;
}

/** You change your own entries; the cookbook's owner may also delete anyone's. */
export function canChangeLog(
  log: Pick<CookLog, 'userId'>,
  userId: string,
  role: CookbookRole,
  change: 'edit' | 'delete'
) {
  if (log.userId === userId) return true;
  return change === 'delete' && role === 'owner';
}

export async function addCookLog(
  db: Db,
  values: {
    recipeId: string;
    userId: string;
    cookedOn: string;
    rating: number | null;
    notes: string | null;
  }
) {
  const [created] = await db.insert(cookLogs).values(values).returning();
  return created;
}

export async function updateCookLog(
  db: Db,
  logId: string,
  values: { cookedOn: string; rating: number | null; notes: string | null }
) {
  await db
    .update(cookLogs)
    .set({ ...values, updatedAt: new Date() })
    .where(eq(cookLogs.id, logId));
}

export async function deleteCookLog(db: Db, logId: string) {
  await db.delete(cookLogs).where(eq(cookLogs.id, logId));
}
