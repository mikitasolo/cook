import 'server-only';
import { and, arrayContains, asc, count, eq, ilike, inArray, sql } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { cookbooks, recipes, type Recipe } from '@/db/schema';
import { canReadCookbookSql, getCookbookAccess, type CookbookAccess } from '@/lib/access';
import { cookStats, NO_STATS, type CookStats } from '@/lib/cookLog/data';
import { coverPhotos, type PhotoView } from '@/lib/photos/data';
import { markedRecipeIdsSql, type RecipeMarkKind } from './marks';
import { buildSearchText, normalizeTag, searchWords } from './search';
import type { RecipeData } from './types';

export interface RecipeSummary {
  id: string;
  title: string;
  description: string | null;
  prepMinutes: number | null;
  cookMinutes: number | null;
  tags: string[];
  createdAt: Date;
  ingredientCount: number;
  /** How often it was made and how it's rated (cook_logs). */
  stats: CookStats;
  cover: PhotoView | null;
}

export const RECIPE_SORTS = ['recent', 'name', 'cooked', 'rating'] as const;
export type RecipeSort = (typeof RECIPE_SORTS)[number];

export function parseSort(value: unknown): RecipeSort {
  return RECIPE_SORTS.includes(value as RecipeSort) ? (value as RecipeSort) : 'recent';
}

/** Only the recipes this person marked this way (their own marks, never anyone else's). */
export interface MarkFilter {
  userId: string;
  kind: RecipeMarkKind;
}

/**
 * A cookbook's recipes, optionally only those tagged `tag` and only those the
 * caller marked `mark.kind`, sorted. The caller has already checked `read`
 * access; the mark filter re-checks it in the same query.
 */
export async function listRecipes(
  db: Db,
  cookbookId: string,
  {
    tag,
    sort = 'recent',
    mark,
  }: { tag?: string | null; sort?: RecipeSort; mark?: MarkFilter | null } = {}
): Promise<RecipeSummary[]> {
  const wanted = tag ? normalizeTag(tag) : '';
  const rows = await db
    .select({
      id: recipes.id,
      title: recipes.title,
      description: recipes.description,
      prepMinutes: recipes.prepMinutes,
      cookMinutes: recipes.cookMinutes,
      tags: recipes.tags,
      createdAt: recipes.createdAt,
      ingredients: recipes.ingredients,
    })
    .from(recipes)
    .where(
      and(
        eq(recipes.cookbookId, cookbookId),
        wanted ? arrayContains(recipes.tags, [wanted]) : undefined,
        mark ? inArray(recipes.id, markedRecipeIdsSql(db, mark.userId, mark.kind)) : undefined
      )
    );
  const ids = rows.map((row) => row.id);
  const [stats, covers] = await Promise.all([cookStats(db, ids), coverPhotos(db, ids)]);
  const summaries = rows.map(({ ingredients, ...row }) => ({
    ...row,
    stats: stats.get(row.id) ?? NO_STATS,
    cover: covers.get(row.id) ?? null,
    ingredientCount: ingredients.filter((line) => line.kind === 'item').length,
  }));
  return sortRecipes(summaries, sort);
}

const byTitle = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });

/** Sorts in memory (a cookbook is family-sized); ties fall back to newest first. */
export function sortRecipes<T extends Pick<RecipeSummary, 'title' | 'createdAt' | 'stats'>>(
  list: T[],
  sort: RecipeSort
): T[] {
  const newest = (a: T, b: T) => b.createdAt.getTime() - a.createdAt.getTime();
  const sorted = [...list];
  if (sort === 'name') sorted.sort((a, b) => byTitle.compare(a.title, b.title) || newest(a, b));
  else if (sort === 'cooked')
    sorted.sort(
      (a, b) =>
        (b.stats.lastCookedOn ?? '').localeCompare(a.stats.lastCookedOn ?? '') || newest(a, b)
    );
  else if (sort === 'rating')
    sorted.sort(
      (a, b) => (b.stats.averageRating ?? -1) - (a.stats.averageRating ?? -1) || newest(a, b)
    );
  else sorted.sort(newest);
  return sorted;
}

/** Every tag used in a cookbook, most used first, for filter chips and suggestions. */
export async function cookbookTags(db: Db, cookbookId: string): Promise<string[]> {
  const rows = await db
    .select({ tags: recipes.tags })
    .from(recipes)
    .where(eq(recipes.cookbookId, cookbookId));
  const counts = new Map<string, number>();
  for (const { tags } of rows) for (const tag of tags) counts.set(tag, (counts.get(tag) ?? 0) + 1);
  return [...counts]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 50)
    .map(([tag]) => tag);
}

export interface SearchHit {
  id: string;
  title: string;
  description: string | null;
  tags: string[];
  cookbookId: string;
  cookbookName: string;
}

/**
 * Recipes in every cookbook `userId` can open whose search text contains every
 * word of `query`, optionally only those they marked `mark`; title matches
 * first. Never anything outside their cookbooks.
 */
export async function searchRecipes(
  db: Db,
  userId: string,
  query: string,
  { limit = 50, mark }: { limit?: number; mark?: RecipeMarkKind | null } = {}
): Promise<SearchHit[]> {
  const words = searchWords(query);
  if (words.length === 0) return [];
  const canOpen = canReadCookbookSql(db, userId);
  const titleFirst = sql`case when ${and(...words.map((w) => ilike(recipes.title, `%${w}%`)))} then 0 else 1 end`;
  return db
    .select({
      id: recipes.id,
      title: recipes.title,
      description: recipes.description,
      tags: recipes.tags,
      cookbookId: cookbooks.id,
      cookbookName: cookbooks.name,
    })
    .from(recipes)
    .innerJoin(cookbooks, eq(cookbooks.id, recipes.cookbookId))
    .where(
      and(
        canOpen,
        ...words.map((w) => ilike(recipes.searchText, `%${w}%`)),
        mark ? inArray(recipes.id, markedRecipeIdsSql(db, userId, mark)) : undefined
      )
    )
    .orderBy(titleFirst, asc(recipes.title))
    .limit(limit);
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
  { photos: _photos, ...data }: RecipeData
): Promise<Recipe> {
  const [created] = await db
    .insert(recipes)
    .values({ ...data, cookbookId, createdBy, searchText: buildSearchText(data) })
    .returning();
  return created;
}

/**
 * A new, independent recipe in `targetCookbookId` with `source`'s content:
 * title, description, servings, times, ingredients, steps, notes, source link
 * and tags, its search text rebuilt. Its photos are copied by the caller
 * (`copyRecipeAction`, as new files); the cook log isn't copied.
 * The caller has checked `read` on the source and `editRecipes` on the target.
 */
export async function copyRecipe(
  db: Db,
  source: Recipe,
  targetCookbookId: string,
  createdBy: string
): Promise<Recipe> {
  return createRecipe(db, targetCookbookId, createdBy, {
    title: source.title,
    description: source.description,
    servings: source.servings,
    prepMinutes: source.prepMinutes,
    cookMinutes: source.cookMinutes,
    ingredients: source.ingredients,
    steps: source.steps,
    notes: source.notes,
    sourceUrl: source.sourceUrl,
    tags: source.tags,
    photos: [],
  });
}

export async function updateRecipe(
  db: Db,
  recipeId: string,
  { photos: _photos, ...data }: RecipeData
): Promise<boolean> {
  const updated = await db
    .update(recipes)
    .set({ ...data, searchText: buildSearchText(data), updatedAt: new Date() })
    .where(eq(recipes.id, recipeId))
    .returning({ id: recipes.id });
  return updated.length === 1;
}

export async function deleteRecipe(db: Db, recipeId: string): Promise<void> {
  await db.delete(recipes).where(eq(recipes.id, recipeId));
}
