import 'server-only';
import { and, asc, eq, gte, inArray, isNull, lte, or, sql, type SQL } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { cookbooks, mealPlanEntries, recipes, users } from '@/db/schema';
import { canReadCookbookSql, isCookbookOwnerSql } from '@/lib/access';
import type { CalendarDate } from '@/lib/calendarDate';
import type { PlanEntry } from './types';

export type { PlanEntry };

/**
 * The meal plan: recipes people mean to cook on calendar days. An entry is
 * private to the person who planned it (`cookbook_id` null) or shared with
 * the recipe's cookbook (`cookbook_id` = that cookbook), where everyone who
 * can open the cookbook sees it, as with the cook log. Every read and write
 * re-checks access in the same query (`canReadCookbookSql`, from
 * lib/access.ts), so losing access to a cookbook hides its entries, your own
 * and the shared ones, without deleting them. Deleting the recipe or the
 * cookbook deletes them (ON DELETE CASCADE).
 *
 * Every query joins `recipes` and then `cookbooks` on the recipe's cookbook,
 * so `cookbooks` below is always the entry's recipe's cookbook.
 */

/**
 * Entries `userId` may see: their own, and the ones shared with the recipe's
 * cookbook, on recipes in cookbooks they can open now. Someone else's private
 * entry never matches.
 */
function visibleTo(db: Db, userId: string): SQL {
  return and(
    canReadCookbookSql(db, userId),
    or(eq(mealPlanEntries.userId, userId), eq(mealPlanEntries.cookbookId, cookbooks.id))
  ) as SQL;
}

/**
 * Entries `userId` may take off the plan: ones they can see that they added,
 * or, for the cookbook's owner, any entry shared with it (as with the cook
 * log: you remove your own, the owner removes anything).
 */
function removableBy(db: Db, userId: string): SQL {
  return and(visibleTo(db, userId), mayRemove(userId)) as SQL;
}

/** The removal rule alone, for an entry already known to be visible. */
function mayRemove(userId: string): SQL {
  return or(
    eq(mealPlanEntries.userId, userId),
    and(eq(mealPlanEntries.cookbookId, cookbooks.id), isCookbookOwnerSql(userId))
  ) as SQL;
}

/**
 * The plan `userId` sees from `from` to `to` (inclusive), by day, then in the
 * order added: their own entries mixed with the shared entries of every
 * cookbook they can open. The planner is named by display name only.
 */
export async function planEntries(
  db: Db,
  userId: string,
  from: CalendarDate,
  to: CalendarDate
): Promise<PlanEntry[]> {
  const rows = await db
    .select({
      id: mealPlanEntries.id,
      day: mealPlanEntries.day,
      cookLogId: mealPlanEntries.cookLogId,
      plannerId: mealPlanEntries.userId,
      sharedWith: mealPlanEntries.cookbookId,
      plannerName: users.name,
      canRemove: sql<boolean>`coalesce(${mayRemove(userId)}, false)`.mapWith(Boolean),
      recipeId: recipes.id,
      title: recipes.title,
      cookbookId: cookbooks.id,
      cookbookName: cookbooks.name,
      ingredients: recipes.ingredients,
    })
    .from(mealPlanEntries)
    .innerJoin(recipes, eq(recipes.id, mealPlanEntries.recipeId))
    .innerJoin(cookbooks, eq(cookbooks.id, recipes.cookbookId))
    .innerJoin(users, eq(users.id, mealPlanEntries.userId))
    .where(and(visibleTo(db, userId), gte(mealPlanEntries.day, from), lte(mealPlanEntries.day, to)))
    .orderBy(
      asc(mealPlanEntries.day),
      asc(mealPlanEntries.createdAt),
      asc(recipes.title),
      asc(mealPlanEntries.id)
    );
  return rows.map(({ cookLogId, plannerId, sharedWith, plannerName, ...row }) => {
    const mine = plannerId === userId;
    const shared = sharedWith !== null;
    return {
      ...row,
      cooked: cookLogId !== null,
      shared,
      mine,
      // Only a shared entry names its planner; trimmed, never an email.
      plannedBy: shared && !mine ? plannerName?.trim() || null : null,
    };
  });
}

/** An entry `userId` can see, while they can open its recipe; null otherwise. */
export async function getPlanEntry(
  db: Db,
  userId: string,
  entryId: string
): Promise<{ id: string; recipeId: string; day: CalendarDate; cookLogId: string | null } | null> {
  const [row] = await db
    .select({
      id: mealPlanEntries.id,
      recipeId: mealPlanEntries.recipeId,
      day: mealPlanEntries.day,
      cookLogId: mealPlanEntries.cookLogId,
    })
    .from(mealPlanEntries)
    .innerJoin(recipes, eq(recipes.id, mealPlanEntries.recipeId))
    .innerJoin(cookbooks, eq(cookbooks.id, recipes.cookbookId))
    .where(and(visibleTo(db, userId), eq(mealPlanEntries.id, entryId)))
    .limit(1);
  return row ?? null;
}

/**
 * Puts a recipe on a day of `userId`'s plan, private or shared with the
 * recipe's own cookbook, and answers the entry's id. The entry is only written
 * while the recipe is readable, checked inside the insert itself (no gap
 * between the check and the write); a recipe that can't be opened gets no
 * entry and answers null. Planning the same recipe on the same day twice keeps
 * the one entry; sharing it then shares that entry, but "Just me" never makes
 * a shared entry private again (others may already rely on it, or have cooked
 * it): only removing it does.
 */
export async function addToPlan(
  db: Db,
  userId: string,
  recipeId: string,
  day: CalendarDate,
  shared = false
): Promise<string | null> {
  await db
    .insert(mealPlanEntries)
    .select(
      db
        .select({
          id: sql<string>`${crypto.randomUUID()}`.as('id'),
          userId: sql<string>`${userId}`.as('user_id'),
          recipeId: recipes.id,
          day: sql<string>`${day}::date`.as('day'),
          // Shared only ever with the recipe's own cookbook.
          cookbookId: shared
            ? sql<string | null>`${recipes.cookbookId}`.as('cookbook_id')
            : sql<string | null>`null`.as('cookbook_id'),
          cookLogId: sql<string | null>`null`.as('cook_log_id'),
          createdAt: sql<Date>`now()`.as('created_at'),
        })
        .from(recipes)
        .innerJoin(cookbooks, eq(cookbooks.id, recipes.cookbookId))
        .where(and(eq(recipes.id, recipeId), canReadCookbookSql(db, userId)))
    )
    .onConflictDoUpdate({
      target: [mealPlanEntries.userId, mealPlanEntries.day, mealPlanEntries.recipeId],
      // Only ever widens: private → shared, never back.
      set: { cookbookId: sql`coalesce(${mealPlanEntries.cookbookId}, excluded.cookbook_id)` },
    });
  const [row] = await db
    .select({ id: mealPlanEntries.id })
    .from(mealPlanEntries)
    .innerJoin(recipes, eq(recipes.id, mealPlanEntries.recipeId))
    .innerJoin(cookbooks, eq(cookbooks.id, recipes.cookbookId))
    .where(
      and(
        eq(mealPlanEntries.userId, userId),
        canReadCookbookSql(db, userId),
        eq(mealPlanEntries.recipeId, recipeId),
        eq(mealPlanEntries.day, day)
      )
    )
    .limit(1);
  return row?.id ?? null;
}

/**
 * Takes an entry off the plan: one `userId` added, or, for the cookbook's
 * owner, one shared with it; only while they can open its recipe. Anything
 * else (missing, hidden, someone else's) answers false and deletes nothing.
 */
export async function removeFromPlan(db: Db, userId: string, entryId: string): Promise<boolean> {
  const removable = db
    .select({ id: mealPlanEntries.id })
    .from(mealPlanEntries)
    .innerJoin(recipes, eq(recipes.id, mealPlanEntries.recipeId))
    .innerJoin(cookbooks, eq(cookbooks.id, recipes.cookbookId))
    .where(and(eq(mealPlanEntries.id, entryId), removableBy(db, userId)));
  const deleted = await db
    .delete(mealPlanEntries)
    .where(and(eq(mealPlanEntries.id, entryId), inArray(mealPlanEntries.id, removable)))
    .returning({ id: mealPlanEntries.id });
  return deleted.length > 0;
}

/**
 * Locks an entry `userId` can see for the rest of the transaction and answers
 * whether it's still there, still visible (access re-checked in the same
 * query, so access lost since an earlier check answers null) and not yet
 * cooked: 'open', 'cooked' or null.
 */
export async function lockPlanEntry(
  tx: Db,
  userId: string,
  entryId: string
): Promise<'open' | 'cooked' | null> {
  const [row] = await tx
    .select({ cookLogId: mealPlanEntries.cookLogId })
    .from(mealPlanEntries)
    .innerJoin(recipes, eq(recipes.id, mealPlanEntries.recipeId))
    .innerJoin(cookbooks, eq(cookbooks.id, recipes.cookbookId))
    .where(and(visibleTo(tx, userId), eq(mealPlanEntries.id, entryId)))
    .for('update', { of: mealPlanEntries });
  if (!row) return null;
  return row.cookLogId === null ? 'open' : 'cooked';
}

/** Records the cook log entry made from a plan entry (still open, see lockPlanEntry). */
export async function markPlanEntryCooked(
  tx: Db,
  entryId: string,
  cookLogId: string
): Promise<void> {
  await tx
    .update(mealPlanEntries)
    .set({ cookLogId })
    .where(and(eq(mealPlanEntries.id, entryId), isNull(mealPlanEntries.cookLogId)));
}
