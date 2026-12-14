import 'server-only';
import { and, eq, gt, inArray, or, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { Db } from '@/db/client';
import { cookbookMembers, cookbooks, cookbookVisits, cookLogs, recipes } from '@/db/schema';
import { canReadCookbookSql } from '@/lib/access';
import { isPersonReading } from '@/lib/activity/reading';

/*
 * The unread dot on the home shelf: a cookbook has news for someone when
 * another person added a recipe, logged a cook or joined since they last
 * opened its page or one of its recipes. The same events as the activity
 * feed (lib/activity/data.ts), derived from the rows themselves; your own
 * never count. Only cookbooks the
 * caller can open are ever read, decided in the query (`canReadCookbookSql`).
 */

/**
 * Records that `userId` opened the cookbook (its page, or one of its
 * recipes) now. Access is decided again in the write itself, so someone who
 * can't open the cookbook leaves no row.
 * The time only moves forward, whichever of two overlapping requests lands
 * last. Call it before reading what the page shows, so what is written while
 * those reads run still counts as new next time. (Rows take their time from
 * their transaction's start, so a save already open at this moment can slip
 * by unflagged: a sub-second window, accepted.)
 */
export async function markCookbookSeen(db: Db, userId: string, cookbookId: string): Promise<void> {
  await db
    .insert(cookbookVisits)
    .select(
      db
        .select({
          cookbookId: cookbooks.id,
          userId: sql<string>`${userId}`.as('user_id'),
          seenAt: sql<Date>`now()`.as('seen_at'),
        })
        .from(cookbooks)
        .where(and(eq(cookbooks.id, cookbookId), canReadCookbookSql(db, userId)))
    )
    .onConflictDoUpdate({
      target: [cookbookVisits.cookbookId, cookbookVisits.userId],
      set: { seenAt: sql`greatest(${cookbookVisits.seenAt}, excluded.seen_at)` },
    });
}

/**
 * `markCookbookSeen` for the pages that count as opening the cookbook (its
 * own page, one of its recipes), when the request is the person opening it
 * (`isPersonReading`): the offline worker's background copy or a browser
 * prefetch isn't anyone reading, so it leaves the dot.
 */
export async function markCookbookSeenOnRead(
  db: Db,
  userId: string,
  cookbookId: string,
  requestHeaders: Headers
): Promise<void> {
  if (!isPersonReading(requestHeaders)) return;
  await markCookbookSeen(db, userId, cookbookId);
}

/**
 * The ids, among `cookbookIds`, of cookbooks `userId` can open that have
 * something new by someone else since they last opened them. Never opened:
 * since they got access (the owner since it was made, a member since they
 * last joined), so what was there before you arrived isn't news.
 */
export async function unreadCookbookIds(
  db: Db,
  userId: string,
  cookbookIds: string[]
): Promise<Set<string>> {
  if (cookbookIds.length === 0) return new Set();
  const me = alias(cookbookMembers, 'me');
  // The later of their last visit and when they got access: a member who
  // left and came back keeps an old visit row, but what happened while they
  // were out isn't news either.
  const seenSince = sql`greatest(${cookbookVisits.seenAt}, coalesce(${me.createdAt}, ${cookbooks.createdAt}))`;
  // `is distinct from`: a recipe or cook whose author's account is gone (null) is someone else's.
  const recipeAdded = db
    .select({ one: sql`1` })
    .from(recipes)
    .where(
      and(
        eq(recipes.cookbookId, cookbooks.id),
        sql`${recipes.createdBy} is distinct from ${userId}`,
        gt(recipes.createdAt, seenSince)
      )
    );
  const cooked = db
    .select({ one: sql`1` })
    .from(cookLogs)
    .innerJoin(recipes, eq(recipes.id, cookLogs.recipeId))
    .where(
      and(
        eq(recipes.cookbookId, cookbooks.id),
        sql`${cookLogs.userId} is distinct from ${userId}`,
        gt(cookLogs.createdAt, seenSince)
      )
    );
  const joined = db
    .select({ one: sql`1` })
    .from(cookbookMembers)
    .where(
      and(
        eq(cookbookMembers.cookbookId, cookbooks.id),
        sql`${cookbookMembers.userId} <> ${userId}`,
        gt(cookbookMembers.createdAt, seenSince)
      )
    );

  const rows = await db
    .select({ id: cookbooks.id })
    .from(cookbooks)
    .leftJoin(
      cookbookVisits,
      and(eq(cookbookVisits.cookbookId, cookbooks.id), eq(cookbookVisits.userId, userId))
    )
    .leftJoin(me, and(eq(me.cookbookId, cookbooks.id), eq(me.userId, userId)))
    .where(
      and(
        inArray(cookbooks.id, cookbookIds),
        canReadCookbookSql(db, userId),
        or(sql`exists (${recipeAdded})`, sql`exists (${cooked})`, sql`exists (${joined})`)
      )
    );
  return new Set(rows.map((row) => row.id));
}
