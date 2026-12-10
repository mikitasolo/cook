import 'server-only';
import { and, desc, eq, sql, type SQL } from 'drizzle-orm';
import type { Db } from '@/db/client';
import {
  cookbooks,
  RECIPE_MARK_KINDS,
  recipeMarks,
  recipes,
  type RecipeMarkKind,
} from '@/db/schema';
import { canReadCookbookSql } from '@/lib/access';
import type { SearchHit } from './data';

/**
 * A person's private marks on recipes: favourites and "want to cook". Only
 * their own marks are ever read, and only on recipes in cookbooks they can
 * open now, decided in the same query (`canReadCookbookSql`): losing access
 * to a cookbook hides the marks without deleting them.
 */
export { RECIPE_MARK_KINDS, type RecipeMarkKind };

export function isMarkKind(value: unknown): value is RecipeMarkKind {
  return RECIPE_MARK_KINDS.includes(value as RecipeMarkKind);
}

/** A mark kind from a URL parameter, or null. */
export function parseMarkKind(value: unknown): RecipeMarkKind | null {
  return isMarkKind(value) ? value : null;
}

/** Recipes and their cookbooks, limited to the ones `userId` can open. */
function readableRecipe(db: Db, userId: string, recipeId?: string): SQL {
  const canOpen = canReadCookbookSql(db, userId);
  return (recipeId ? and(eq(recipes.id, recipeId), canOpen) : canOpen) as SQL;
}

/**
 * Ids of the recipes `userId` marked `kind` and can still open, as a subquery
 * for `inArray(recipes.id, …)`.
 */
export function markedRecipeIdsSql(db: Db, userId: string, kind: RecipeMarkKind) {
  return db
    .select({ id: recipeMarks.recipeId })
    .from(recipeMarks)
    .innerJoin(recipes, eq(recipes.id, recipeMarks.recipeId))
    .innerJoin(cookbooks, eq(cookbooks.id, recipes.cookbookId))
    .where(
      and(eq(recipeMarks.userId, userId), eq(recipeMarks.kind, kind), readableRecipe(db, userId))
    );
}

/** The marks `userId` has on one recipe; none when they can't open it. */
export async function marksOn(db: Db, userId: string, recipeId: string): Promise<RecipeMarkKind[]> {
  const rows = await db
    .select({ kind: recipeMarks.kind })
    .from(recipeMarks)
    .innerJoin(recipes, eq(recipes.id, recipeMarks.recipeId))
    .innerJoin(cookbooks, eq(cookbooks.id, recipes.cookbookId))
    .where(and(eq(recipeMarks.userId, userId), readableRecipe(db, userId, recipeId)));
  return RECIPE_MARK_KINDS.filter((kind) => rows.some((row) => row.kind === kind));
}

/**
 * Puts a mark on or takes it off, and answers the recipe's marks after. A mark
 * is only written while the recipe is readable, checked inside the insert
 * itself (no gap between the check and the write); a recipe that can't be
 * opened gets no mark and answers null.
 */
export async function setRecipeMark(
  db: Db,
  userId: string,
  recipeId: string,
  kind: RecipeMarkKind,
  on: boolean
): Promise<RecipeMarkKind[] | null> {
  if (on) {
    await db
      .insert(recipeMarks)
      .select(
        db
          .select({
            userId: sql<string>`${userId}`.as('user_id'),
            recipeId: recipes.id,
            kind: sql<RecipeMarkKind>`${kind}`.as('kind'),
            createdAt: sql<Date>`now()`.as('created_at'),
          })
          .from(recipes)
          .innerJoin(cookbooks, eq(cookbooks.id, recipes.cookbookId))
          .where(readableRecipe(db, userId, recipeId))
      )
      .onConflictDoNothing();
  } else {
    await db
      .delete(recipeMarks)
      .where(
        and(
          eq(recipeMarks.userId, userId),
          eq(recipeMarks.recipeId, recipeId),
          eq(recipeMarks.kind, kind)
        )
      );
  }
  const marks = await marksOn(db, userId, recipeId);
  if (on && !marks.includes(kind)) return null;
  return marks;
}

/**
 * Recipes `userId` marked `kind` in cookbooks they can open, most recently
 * marked first, in the shape of search results.
 */
export async function markedRecipes(
  db: Db,
  userId: string,
  kind: RecipeMarkKind,
  limit = 50
): Promise<SearchHit[]> {
  return db
    .select({
      id: recipes.id,
      title: recipes.title,
      description: recipes.description,
      tags: recipes.tags,
      cookbookId: cookbooks.id,
      cookbookName: cookbooks.name,
    })
    .from(recipeMarks)
    .innerJoin(recipes, eq(recipes.id, recipeMarks.recipeId))
    .innerJoin(cookbooks, eq(cookbooks.id, recipes.cookbookId))
    .where(
      and(eq(recipeMarks.userId, userId), eq(recipeMarks.kind, kind), readableRecipe(db, userId))
    )
    .orderBy(desc(recipeMarks.createdAt), recipes.title)
    .limit(limit);
}
