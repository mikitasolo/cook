'use server';

import type { Route } from 'next';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { getDb } from '@/db/client';
import { authorizeCookbook, can } from '@/lib/access';
import {
  copyRecipe,
  createRecipe,
  deleteRecipe,
  getRecipeForUser,
  updateRecipe,
} from '@/lib/recipes/data';
import {
  fieldErrors,
  recipeInputSchema,
  type FieldErrors,
  type RecipeInput,
} from '@/lib/recipes/types';
import { isForeignKeyViolation } from '@/lib/dbErrors';
import { copyPhotoFiles, PhotoCopyFailed, type CopiedPhotoFile } from '@/lib/photos/copy';
import {
  addCopiedPhotos,
  lockPhotoQuota,
  lockPhotoUrlsOfRecipes,
  PhotoNotAttachable,
  recipePhotoFiles,
  setRecipePhotos,
  USER_PHOTO_QUOTA_BYTES,
  usedPhotoBytes,
} from '@/lib/photos/data';
import { getPhotoStorage } from '@/lib/photos/storage';
import { rateLimit, retryAfterText, userKey } from '@/lib/rateLimit';
import { getCurrentUser } from '@/lib/session';

export type SaveRecipeResult = { error: string; fieldErrors?: FieldErrors };

const GONE = "This recipe isn't available any more.";
const NOT_EDITOR = 'Only the owner and editors of this cookbook can change its recipes.';
const INVALID = 'Some fields need a look.';
const PHOTO_GONE = 'A photo couldn’t be added. Remove it and upload it again.';

async function signedInUserId(): Promise<string> {
  const user = await getCurrentUser();
  if (!user) redirect('/sign-in');
  return user.id;
}

/** Adds a recipe to a cookbook the caller may edit, then opens it. */
export async function createRecipeAction(
  cookbookId: string,
  input: RecipeInput
): Promise<SaveRecipeResult> {
  const userId = await signedInUserId();
  const db = await getDb();
  const result = await authorizeCookbook(db, userId, cookbookId, 'editRecipes');
  if (!result.ok) {
    return {
      error: result.reason === 'forbidden' ? NOT_EDITOR : "This cookbook isn't available any more.",
    };
  }

  const parsed = recipeInputSchema.safeParse(input);
  if (!parsed.success) return { error: INVALID, fieldErrors: fieldErrors(parsed.error) };

  let recipe;
  try {
    recipe = await db.transaction(async (tx) => {
      const created = await createRecipe(tx, cookbookId, userId, parsed.data);
      await setRecipePhotos(tx, {
        recipeId: created.id,
        actorId: userId,
        photoIds: parsed.data.photos,
      });
      return created;
    });
  } catch (error) {
    if (error instanceof PhotoNotAttachable) return { error: PHOTO_GONE };
    throw error;
  }
  revalidatePath(`/cookbooks/${cookbookId}`);
  revalidatePath('/');
  redirect(`/recipes/${recipe.id}` as Route);
}

/** Saves changes to a recipe the caller may edit, then shows it. */
export async function updateRecipeAction(
  recipeId: string,
  input: RecipeInput
): Promise<SaveRecipeResult> {
  const userId = await signedInUserId();
  const db = await getDb();
  const found = await getRecipeForUser(db, userId, recipeId);
  if (!found) return { error: GONE };
  if (!can(found.access.role, 'editRecipes')) return { error: NOT_EDITOR };

  const parsed = recipeInputSchema.safeParse(input);
  if (!parsed.success) return { error: INVALID, fieldErrors: fieldErrors(parsed.error) };

  let dropped: string[] | null;
  try {
    dropped = await db.transaction(async (tx) => {
      // No row updated: the recipe was deleted after the check above.
      if (!(await updateRecipe(tx, recipeId, parsed.data))) return null;
      return setRecipePhotos(tx, { recipeId, actorId: userId, photoIds: parsed.data.photos });
    });
  } catch (error) {
    if (error instanceof PhotoNotAttachable) return { error: PHOTO_GONE };
    // The recipe was deleted after the check above: attaching its photos broke the foreign key.
    if (isForeignKeyViolation(error)) return { error: GONE };
    throw error;
  }
  if (!dropped) return { error: GONE };
  // Free removed photos' files only once the save has committed.
  await getPhotoStorage().remove(dropped);
  revalidatePath(`/recipes/${recipeId}`);
  revalidatePath(`/cookbooks/${found.recipe.cookbookId}`);
  redirect(`/recipes/${recipeId}` as Route);
}

const TARGET_GONE = "That cookbook isn't available any more.";
const NOT_TARGET_EDITOR = 'You can only copy into a cookbook you can add recipes to.';
const SAME_COOKBOOK = 'This recipe is already in that cookbook. Pick another one.';
const COPY_NO_SPACE =
  'This recipe’s photos won’t fit in your photo space. Remove some photos first.';
const COPY_PHOTOS_FAILED = 'The photos couldn’t be copied. Try again.';

class CopyRefused extends Error {
  constructor(readonly reason: 'source' | 'not-found' | 'forbidden' | 'quota') {
    super(reason);
  }
}

function targetRefusal(reason: 'not-found' | 'forbidden'): string {
  return reason === 'forbidden' ? NOT_TARGET_EDITOR : TARGET_GONE;
}

function copyRefusal(reason: CopyRefused['reason']): string {
  if (reason === 'source') return GONE;
  if (reason === 'quota') return COPY_NO_SPACE;
  return targetRefusal(reason);
}

/**
 * Copies a recipe the caller can read into another cookbook they may add
 * recipes to, as a new recipe of their own, with its photos, then opens the
 * copy. The cook log (and its photos) stays with the original.
 *
 * Photos (COOK-33): each one gets a new file of the copier's own, copied
 * inside the store before the transaction and recorded in it as the copier's
 * photo on the copy, so deleting either recipe frees only its own files. They
 * count against the copier's photo quota and, one each, the `upload` rate
 * limit (spent before copying, so a copy refused later still spent them, as
 * a failed upload does); over either, nothing is copied. A transaction that rolls back frees
 * every copied file; a photo taken off the source meanwhile isn't kept.
 */
export async function copyRecipeAction(
  recipeId: string,
  targetCookbookId: string
): Promise<{ error: string }> {
  const userId = await signedInUserId();
  const db = await getDb();
  // The source first: a recipe the caller can't open answers like a missing
  // one, whatever the target, so nothing about it leaks through the target.
  if (typeof recipeId !== 'string') return { error: GONE };
  const found = await getRecipeForUser(db, userId, recipeId);
  if (!found || !can(found.access.role, 'read')) return { error: GONE };
  if (typeof targetCookbookId !== 'string') return { error: TARGET_GONE };
  if (targetCookbookId === found.recipe.cookbookId) return { error: SAME_COOKBOOK };
  const target = await authorizeCookbook(db, userId, targetCookbookId, 'editRecipes');
  if (!target.ok) return { error: targetRefusal(target.reason) };

  const sourcePhotos = await recipePhotoFiles(db, recipeId);
  if (sourcePhotos.length > 0) {
    const bytes = sourcePhotos.reduce((total, photo) => total + photo.bytes, 0);
    if ((await usedPhotoBytes(db, userId)) + bytes > USER_PHOTO_QUOTA_BYTES) {
      return { error: COPY_NO_SPACE };
    }
    for (let i = 0; i < sourcePhotos.length; i++) {
      const limited = await rateLimit('upload', userKey(userId));
      if (!limited.ok) {
        return {
          error: `That’s a lot of photos at once. Try again ${retryAfterText(limited.retryAfterSeconds)}.`,
        };
      }
    }
  }

  // The store only when there is something to copy: a recipe without photos
  // copies as it always has.
  let copied: CopiedPhotoFile[] = [];
  if (sourcePhotos.length > 0) {
    try {
      copied = await copyPhotoFiles(getPhotoStorage(), sourcePhotos, userId);
    } catch (error) {
      if (!(error instanceof PhotoCopyFailed)) throw error;
      // A file that won't copy is most often one freed since it was read: a
      // recipe deleted (or no longer shared) meanwhile answers like a missing one.
      const now = await getRecipeForUser(db, userId, recipeId);
      return { error: now && can(now.access.role, 'read') ? COPY_PHOTOS_FAILED : GONE };
    }
  }

  let copy;
  let unused: string[];
  try {
    ({ copy, unused } = await db.transaction(async (tx) => {
      // The checks above aren't locks. Re-read the source here, so the copy
      // has what it holds now and a source lost meanwhile copies nothing;
      // re-check the target after the write, so a role taken away before
      // then rolls the copy back instead of keeping it.
      const source = await getRecipeForUser(tx, userId, recipeId);
      if (!source || !can(source.access.role, 'read')) throw new CopyRefused('source');
      const created = await copyRecipe(tx, source.recipe, targetCookbookId, userId);
      // Only photos still on the source: one taken off since its file was
      // copied isn't kept (one added since isn't copied).
      // Recorded in the source's order now, so the copy's cover is its cover.
      const byId = new Map(copied.map((file) => [file.sourceId, file]));
      const kept = (await recipePhotoFiles(tx, recipeId)).flatMap((photo) => {
        const file = byId.get(photo.id);
        return file ? [file] : [];
      });
      const still = new Set(kept.map((file) => file.sourceId));
      if (kept.length > 0) {
        // The quota again, now the copy's photos count. The lock queues this
        // person's copies one behind the other, so two at once can't both
        // pass; an upload doesn't take it (uploads never have), so one
        // committing alongside a copy can still go a photo over.
        await lockPhotoQuota(tx, userId);
        await addCopiedPhotos(tx, created.id, userId, kept);
        if ((await usedPhotoBytes(tx, userId)) > USER_PHOTO_QUOTA_BYTES) {
          throw new CopyRefused('quota');
        }
      }
      const allowed = await authorizeCookbook(tx, userId, targetCookbookId, 'editRecipes');
      if (!allowed.ok) throw new CopyRefused(allowed.reason);
      return {
        copy: created,
        unused: copied.filter((file) => !still.has(file.sourceId)).map((file) => file.url),
      };
    }));
  } catch (error) {
    // Nothing was recorded: no row points at the copied files, so free them.
    if (copied.length > 0) {
      await getPhotoStorage()
        .remove(copied.map((file) => file.url))
        .catch(() => {});
    }
    if (error instanceof CopyRefused) return { error: copyRefusal(error.reason) };
    // The target cookbook was deleted between the check and the write (the
    // only other foreign keys, `created_by` and the photos' owner, are the
    // signed-in caller).
    if (isForeignKeyViolation(error)) return { error: TARGET_GONE };
    throw error;
  }
  if (unused.length > 0) await getPhotoStorage().remove(unused);
  revalidatePath(`/cookbooks/${targetCookbookId}`);
  revalidatePath('/');
  redirect(`/recipes/${copy.id}` as Route);
}

export async function deleteRecipeAction(recipeId: string): Promise<{ error: string }> {
  const userId = await signedInUserId();
  const db = await getDb();
  const found = await getRecipeForUser(db, userId, recipeId);
  if (!found) return { error: GONE };
  if (!can(found.access.role, 'editRecipes')) return { error: NOT_EDITOR };

  // The recipe's photos and its log entries' photos; rows cascade, files go after commit.
  const files = await db.transaction(async (tx) => {
    const urls = await lockPhotoUrlsOfRecipes(tx, [recipeId]);
    await deleteRecipe(tx, recipeId);
    return urls;
  });
  await getPhotoStorage().remove(files);
  revalidatePath(`/cookbooks/${found.recipe.cookbookId}`);
  revalidatePath('/');
  redirect(`/cookbooks/${found.recipe.cookbookId}` as Route);
}
