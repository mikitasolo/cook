import { MAX_AGE_MS, RECIPES_CACHE, RECIPE_PATH, SAVED_AT_HEADER, TITLE_HEADER } from './constants';

export interface SavedRecipe {
  path: string;
  title: string;
  savedAt: number;
}

/**
 * One cached page as a saved recipe for the /offline list, or null: anything
 * that isn't a recipe page or its cook mode, and copies older than MAX_AGE_MS
 * (the worker won't serve those).
 */
export function toSavedRecipe(url: string, headers: Headers, now: number): SavedRecipe | null {
  const path = new URL(url).pathname;
  if (!RECIPE_PATH.test(path)) return null;
  const savedAt = Number(headers.get(SAVED_AT_HEADER)) || 0;
  if (now - savedAt > MAX_AGE_MS) return null;
  let title = '';
  try {
    title = decodeURIComponent(headers.get(TITLE_HEADER) ?? '').trim();
  } catch {
    // A malformed title: the list falls back to a generic name.
  }
  return { path, title, savedAt };
}

/**
 * The recipes kept on this device, newest first, one line each: the recipe
 * page, or its cook mode when only that was opened. Browser only; empty
 * without the Cache API.
 */
export async function listSavedRecipes(now = Date.now()): Promise<SavedRecipe[]> {
  if (typeof caches === 'undefined' || !(await caches.has(RECIPES_CACHE))) return [];
  const cache = await caches.open(RECIPES_CACHE);
  const saved: SavedRecipe[] = [];
  for (const request of await cache.keys()) {
    const response = await cache.match(request);
    const recipe = response && toSavedRecipe(request.url, response.headers, now);
    if (recipe) saved.push(recipe);
  }
  const pages = new Set(saved.map((r) => r.path));
  return saved
    .filter((r) => !(r.path.endsWith('/cook') && pages.has(r.path.slice(0, -'/cook'.length))))
    .sort((a, b) => b.savedAt - a.savedAt);
}
