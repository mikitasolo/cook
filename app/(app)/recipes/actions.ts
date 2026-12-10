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
import { lockPhotoUrlsOfRecipes, PhotoNotAttachable, setRecipePhotos } from '@/lib/photos/data';
import { getPhotoStorage } from '@/lib/photos/storage';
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

class CopyRefused extends Error {
  constructor(readonly reason: 'source' | 'not-found' | 'forbidden') {
    super(reason);
  }
}

function targetRefusal(reason: 'not-found' | 'forbidden'): string {
  return reason === 'forbidden' ? NOT_TARGET_EDITOR : TARGET_GONE;
}

/**
 * Copies a recipe the caller can read into another cookbook they may add
 * recipes to, as a new recipe of their own, then opens the copy. Photos and
 * the cook log stay with the original.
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

  let copy;
  try {
    copy = await db.transaction(async (tx) => {
      // The checks above aren't locks. Re-read the source here, so the copy
      // has what it holds now and a source lost meanwhile copies nothing;
      // re-check the target after the write, so a role taken away before
      // then rolls the copy back instead of keeping it.
      const source = await getRecipeForUser(tx, userId, recipeId);
      if (!source || !can(source.access.role, 'read')) throw new CopyRefused('source');
      const created = await copyRecipe(tx, source.recipe, targetCookbookId, userId);
      const still = await authorizeCookbook(tx, userId, targetCookbookId, 'editRecipes');
      if (!still.ok) throw new CopyRefused(still.reason);
      return created;
    });
  } catch (error) {
    if (error instanceof CopyRefused) {
      return { error: error.reason === 'source' ? GONE : targetRefusal(error.reason) };
    }
    // The target cookbook was deleted between the check and the write (the
    // only other foreign key, `created_by`, is the signed-in caller).
    if (isForeignKeyViolation(error)) return { error: TARGET_GONE };
    throw error;
  }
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
