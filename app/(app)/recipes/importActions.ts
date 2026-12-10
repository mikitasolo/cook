'use server';

import { redirect } from 'next/navigation';
import { getDb } from '@/db/client';
import { authorizeCookbook } from '@/lib/access';
import { rateLimit, retryAfterText, userKey } from '@/lib/rateLimit';
import { checkImportUrl } from '@/lib/recipeImport/addressGuard';
import { fetchRecipePage, PageFetchError, type FetchFailure } from '@/lib/recipeImport/fetchPage';
import { fitToLimits, recipeFromHtml, type ImportedRecipe } from '@/lib/recipeImport/jsonLd';
import { getCurrentUser } from '@/lib/session';

export type ImportRecipeResult =
  | { ok: true; recipe: ImportedRecipe; shortened: boolean; host: string }
  | { ok: false; error: string };

const GONE = "This cookbook isn't available any more.";
const NOT_EDITOR = 'Only the owner and editors of this cookbook can add recipes.';
const NO_RECIPE =
  'Couldn’t find a recipe on that page. You can still paste the ingredients and steps below.';

const FAILURES: Record<FetchFailure, string> = {
  invalid: 'Paste a web address starting with https://',
  blocked: 'That address can’t be imported. Use a link to a public recipe page.',
  unreachable: 'Couldn’t open that page. Check the link and try again.',
  http: 'Couldn’t open that page. Check the link and try again.',
  'too-many-redirects': 'Couldn’t open that page. Check the link and try again.',
  timeout: 'That page took too long to answer. Try again in a moment.',
  'not-html': 'That link isn’t a web page.',
  'too-large': 'That page is too big to import.',
};

/**
 * Reads a recipe from a web page for the new-recipe form to show. It saves
 * nothing: the person checks the form and saves it as usual. Only someone who
 * may add recipes to the cookbook can import into it, and the page is fetched
 * by the server through the SSRF guard (lib/recipeImport/).
 *
 * Logs carry the page's host name and the outcome only, never the full URL.
 */
export async function importRecipeAction(
  cookbookId: string,
  url: string
): Promise<ImportRecipeResult> {
  const user = await getCurrentUser();
  if (!user) redirect('/sign-in');

  const db = await getDb();
  const access = await authorizeCookbook(db, user.id, cookbookId, 'editRecipes');
  if (!access.ok) {
    return { ok: false, error: access.reason === 'forbidden' ? NOT_EDITOR : GONE };
  }

  const check = checkImportUrl(typeof url === 'string' ? url : '');
  if (!check.ok) return { ok: false, error: FAILURES[check.reason] };

  const limited = await rateLimit('recipeImport', userKey(user.id));
  if (!limited.ok) {
    return {
      ok: false,
      error: `That’s a lot of imports. Try again ${retryAfterText(limited.retryAfterSeconds)}.`,
    };
  }

  const host = check.url.hostname;
  try {
    const page = await fetchRecipePage(check.url.href);
    const found = recipeFromHtml(page.html, page.url.href);
    logImport(host, found ? 'imported' : 'no-recipe');
    if (!found) return { ok: false, error: NO_RECIPE };
    const { recipe, shortened } = fitToLimits(found);
    return { ok: true, recipe, shortened, host: page.url.hostname };
  } catch (error) {
    if (!(error instanceof PageFetchError)) throw error;
    logImport(host, error.kind);
    return { ok: false, error: FAILURES[error.kind] };
  }
}

function logImport(host: string, outcome: string) {
  console.info(JSON.stringify({ event: 'recipe_import', host, outcome }));
}
