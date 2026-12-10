'use server';

import { redirect } from 'next/navigation';
import { getDb, type Db } from '@/db/client';
import { authorizeCookbook } from '@/lib/access';
import { storeUploadedPhoto } from '@/lib/photos/create';
import type { PhotoView } from '@/lib/photos/data';
import { rateLimit, retryAfterText, userKey } from '@/lib/rateLimit';
import { checkImportUrl } from '@/lib/recipeImport/addressGuard';
import {
  fetchRecipeImage,
  fetchRecipePage,
  PageFetchError,
  type FetchFailure,
} from '@/lib/recipeImport/fetchPage';
import { fitToLimits, recipePageFromHtml, type ImportedRecipe } from '@/lib/recipeImport/jsonLd';
import { getCurrentUser } from '@/lib/session';

export type ImportRecipeResult =
  | {
      ok: true;
      recipe: ImportedRecipe;
      shortened: boolean;
      host: string;
      /** The page's photo, re-hosted as the importer's own unattached upload. */
      photo: PhotoView | null;
      /** Why the page's photo didn't come along, when it has one. */
      photoNote: string | null;
    }
  | { ok: false; error: string };

const GONE = "This cookbook isn't available any more.";
const NOT_EDITOR = 'Only the owner and editors of this cookbook can add recipes.';
const NO_RECIPE =
  'Couldn’t find a recipe on that page. You can still paste the ingredients and steps below.';
const PHOTO_FAILED = 'The page’s photo couldn’t be brought over. You can add one below.';
const PHOTO_NO_SPACE = 'The page’s photo wasn’t added: you’ve used all your photo space.';

const FAILURES: Record<FetchFailure, string> = {
  invalid: 'Paste a web address starting with https://',
  blocked: 'That address can’t be imported. Use a link to a public recipe page.',
  unreachable: 'Couldn’t open that page. Check the link and try again.',
  http: 'Couldn’t open that page. Check the link and try again.',
  'too-many-redirects': 'Couldn’t open that page. Check the link and try again.',
  timeout: 'That page took too long to answer. Try again in a moment.',
  'not-html': 'That link isn’t a web page.',
  'not-image': 'That link isn’t a web page.',
  'too-large': 'That page is too big to import.',
};

/**
 * Reads a recipe from a web page for the new-recipe form to show. It saves no
 * recipe: the person checks the form and saves it as usual. Only someone who
 * may add recipes to the cookbook can import into it, and the page is fetched
 * by the server through the SSRF guard (lib/recipeImport/).
 *
 * The page's photo, if it lists one, is fetched through the same guard and
 * re-hosted (never hotlinked) as the importer's own unattached upload, which
 * the form attaches by id on save like any upload. It counts against the
 * upload rate limit and the photo quota; if it fails for any reason the import
 * still succeeds, without it, and says so.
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
  let page;
  try {
    page = await fetchRecipePage(check.url.href);
  } catch (error) {
    if (!(error instanceof PageFetchError)) throw error;
    logImport(host, error.kind);
    return { ok: false, error: FAILURES[error.kind] };
  }
  const found = recipePageFromHtml(page.html, page.url.href);
  logImport(host, found ? 'imported' : 'no-recipe');
  if (!found) return { ok: false, error: NO_RECIPE };
  const { recipe, shortened } = fitToLimits(found.recipe);

  const { photo, photoNote } = found.imageUrl
    ? await importPhoto(db, user.id, found.imageUrl, host)
    : { photo: null, photoNote: null };
  return { ok: true, recipe, shortened, host: page.url.hostname, photo, photoNote };
}

/** The page's photo as the importer's upload, or a note saying it didn't come. */
async function importPhoto(
  db: Db,
  userId: string,
  imageUrl: string,
  host: string
): Promise<{ photo: PhotoView | null; photoNote: string | null }> {
  const failed = (outcome: string, photoNote = PHOTO_FAILED) => {
    logImport(host, `photo-${outcome}`);
    return { photo: null, photoNote };
  };
  try {
    // Fetching and re-encoding costs what an upload does, so it counts as one.
    const limited = await rateLimit('upload', userKey(userId));
    if (!limited.ok) return failed('rate-limited');

    const { bytes } = await fetchRecipeImage(imageUrl);
    const stored = await storeUploadedPhoto(db, userId, bytes);
    if (!stored.ok)
      return failed(stored.reason, stored.reason === 'quota' ? PHOTO_NO_SPACE : undefined);
    logImport(host, 'photo-imported');
    return { photo: stored.photo, photoNote: null };
  } catch (error) {
    // Whatever went wrong (the fetch, the store), the recipe still comes through.
    return failed(error instanceof PageFetchError ? error.kind : 'error');
  }
}

function logImport(host: string, outcome: string) {
  console.info(JSON.stringify({ event: 'recipe_import', host, outcome }));
}
