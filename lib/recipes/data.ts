import 'server-only';
import { asc, count, desc, eq, inArray } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { recipes, type Recipe } from '@/db/schema';
import { getCookbookAccess, type CookbookAccess } from '@/lib/access';
import { cookStats, NO_STATS, type CookStats } from '@/lib/cookLog/data';
import type { RecipeData } from './types';

export interface RecipeSummary {
  id: string;
  /** How often it was made and how it's rated (cook_logs). */
  stats: CookStats;
  title: string;
  description: string | null;
  prepMinutes: number | null;
  cookMinutes: number | null;
  ingredientCount: number;
}

/** A cookbook's recipes, newest first. The caller has already checked `read` access. */
export async function listRecipes(db: Db, cookbookId: string): Promise<RecipeSummary[]> {
  const rows = await db
    .select({
      id: recipes.id,
      title: recipes.title,
      description: recipes.description,
      prepMinutes: recipes.prepMinutes,
      cookMinutes: recipes.cookMinutes,
      ingredients: recipes.ingredients,
    })
    .from(recipes)
    .where(eq(recipes.cookbookId, cookbookId))
    .orderBy(desc(recipes.createdAt), asc(recipes.title));
  const stats = await cookStats(
    db,
    rows.map((row) => row.id)
  );
  return rows.map(({ ingredients, ...row }) => ({
    ...row,
    stats: stats.get(row.id) ?? NO_STATS,
    ingredientCount: ingredients.filter((line) => line.kind === 'item').length,
  }));
}

/** How many recipes each cookbook holds, for the home shelf. */
export async function recipeCounts(db: Db, cookbookIds: string[]): Promise<Map<string, number>> {
  if (cookbookIds.length === 0) return new Map();
  const rows = await db
    .select({ cookbookId: recipes.cookbookId, n: count() })
    .from(recipes)
    .where(inArray(recipes.cookbookId, cookbookIds))
    .groupBy(recipes.cookbookId);
  return new Map(rows.map((r) => [r.cookbookId, r.n]));
}

/**
 * A recipe and the caller's access to its cookbook, or null when they can't
 * open it, whether it doesn't exist or its cookbook isn't shared with them.
 */
export async function getRecipeForUser(
  db: Db,
  userId: string,
  recipeId: string
): Promise<{ recipe: Recipe; access: CookbookAccess } | null> {
  const [recipe] = await db.select().from(recipes).where(eq(recipes.id, recipeId)).limit(1);
  if (!recipe) return null;
  const access = await getCookbookAccess(db, userId, recipe.cookbookId);
  return access ? { recipe, access } : null;
}

export async function createRecipe(
  db: Db,
  cookbookId: string,
  createdBy: string,
  data: RecipeData
): Promise<Recipe> {
  const [created] = await db
    .insert(recipes)
    .values({ ...data, cookbookId, createdBy })
    .returning();
  return created;
}

export async function updateRecipe(db: Db, recipeId: string, data: RecipeData): Promise<void> {
  await db
    .update(recipes)
    .set({ ...data, updatedAt: new Date() })
    .where(eq(recipes.id, recipeId));
}

export async function deleteRecipe(db: Db, recipeId: string): Promise<void> {
  await db.delete(recipes).where(eq(recipes.id, recipeId));
}
