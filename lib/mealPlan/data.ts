import 'server-only';
import { and, asc, eq, gte, inArray, isNull, lte, sql, type SQL } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { cookbooks, mealPlanEntries, recipes } from '@/db/schema';
import { canReadCookbookSql } from '@/lib/access';
import type { CalendarDate } from '@/lib/calendarDate';
import type { PlanEntry } from './types';

export type { PlanEntry };

/**
 * A person's meal plan: recipes they mean to cook on calendar days. Private:
 * only their own entries are ever read, and only on recipes in cookbooks they
 * can open now, decided in the same query (`canReadCookbookSql`), so losing
 * access to a cookbook hides its entries without deleting them. Deleting the
 * recipe or the cookbook deletes them (ON DELETE CASCADE).
 */

/** Ids of the recipes `userId` can open, as a subquery for `inArray(…)`. */
function readableRecipeIds(db: Db, userId: string) {
  return db
    .select({ id: recipes.id })
    .from(recipes)
    .innerJoin(cookbooks, eq(cookbooks.id, recipes.cookbookId))
    .where(canReadCookbookSql(db, userId));
}

/** `userId`'s own entries on recipes they can still open. */
function ownReadable(db: Db, userId: string, ...more: (SQL | undefined)[]): SQL {
  return and(eq(mealPlanEntries.userId, userId), canReadCookbookSql(db, userId), ...more) as SQL;
}

/** `userId`'s plan from `from` to `to` (inclusive), by day, then in the order added. */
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
      recipeId: recipes.id,
      title: recipes.title,
      cookbookName: cookbooks.name,
      ingredients: recipes.ingredients,
    })
    .from(mealPlanEntries)
    .innerJoin(recipes, eq(recipes.id, mealPlanEntries.recipeId))
    .innerJoin(cookbooks, eq(cookbooks.id, recipes.cookbookId))
    .where(ownReadable(db, userId, gte(mealPlanEntries.day, from), lte(mealPlanEntries.day, to)))
    .orderBy(asc(mealPlanEntries.day), asc(mealPlanEntries.createdAt), asc(recipes.title));
  return rows.map(({ cookLogId, ...row }) => ({ ...row, cooked: cookLogId !== null }));
}

/** One of `userId`'s entries, while they can open its recipe; null otherwise. */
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
    .where(ownReadable(db, userId, eq(mealPlanEntries.id, entryId)))
    .limit(1);
  return row ?? null;
}

/**
 * Puts a recipe on a day of `userId`'s plan and answers the entry's id. The
 * entry is only written while the recipe is readable, checked inside the
 * insert itself (no gap between the check and the write); a recipe that
 * can't be opened gets no entry and answers null. Planning the same recipe on
 * the same day twice keeps the one entry.
 */
export async function addToPlan(
  db: Db,
  userId: string,
  recipeId: string,
  day: CalendarDate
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
          cookLogId: sql<string | null>`null`.as('cook_log_id'),
          createdAt: sql<Date>`now()`.as('created_at'),
        })
        .from(recipes)
        .innerJoin(cookbooks, eq(cookbooks.id, recipes.cookbookId))
        .where(and(eq(recipes.id, recipeId), canReadCookbookSql(db, userId)))
    )
    .onConflictDoNothing();
  const [row] = await db
    .select({ id: mealPlanEntries.id })
    .from(mealPlanEntries)
    .innerJoin(recipes, eq(recipes.id, mealPlanEntries.recipeId))
    .innerJoin(cookbooks, eq(cookbooks.id, recipes.cookbookId))
    .where(
      ownReadable(db, userId, eq(mealPlanEntries.recipeId, recipeId), eq(mealPlanEntries.day, day))
    )
    .limit(1);
  return row?.id ?? null;
}

/**
 * Takes an entry off `userId`'s plan. Only their own, and only while they can
 * open its recipe (a hidden entry answers like a missing one): false otherwise.
 */
export async function removeFromPlan(db: Db, userId: string, entryId: string): Promise<boolean> {
  const deleted = await db
    .delete(mealPlanEntries)
    .where(
      and(
        eq(mealPlanEntries.id, entryId),
        eq(mealPlanEntries.userId, userId),
        inArray(mealPlanEntries.recipeId, readableRecipeIds(db, userId))
      )
    )
    .returning({ id: mealPlanEntries.id });
  return deleted.length > 0;
}

/**
 * Locks one of `userId`'s entries for the rest of the transaction and answers
 * whether it's still there, still readable (access re-checked in the same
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
    .where(ownReadable(tx, userId, eq(mealPlanEntries.id, entryId)))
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
