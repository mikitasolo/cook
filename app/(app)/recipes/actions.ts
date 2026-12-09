'use server';

import type { Route } from 'next';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { getDb } from '@/db/client';
import { authorizeCookbook, can } from '@/lib/access';
import { createRecipe, deleteRecipe, getRecipeForUser, updateRecipe } from '@/lib/recipes/data';
import {
  fieldErrors,
  recipeInputSchema,
  type FieldErrors,
  type RecipeInput,
} from '@/lib/recipes/types';
import { PhotoNotAttachable, photoUrlsOfRecipes, setRecipePhotos } from '@/lib/photos/data';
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

  let dropped: string[];
  try {
    dropped = await db.transaction(async (tx) => {
      await updateRecipe(tx, recipeId, parsed.data);
      return setRecipePhotos(tx, { recipeId, actorId: userId, photoIds: parsed.data.photos });
    });
  } catch (error) {
    if (error instanceof PhotoNotAttachable) return { error: PHOTO_GONE };
    throw error;
  }
  // Free removed photos' files only once the save has committed.
  await getPhotoStorage().remove(dropped);
  revalidatePath(`/recipes/${recipeId}`);
  revalidatePath(`/cookbooks/${found.recipe.cookbookId}`);
  redirect(`/recipes/${recipeId}` as Route);
}

export async function deleteRecipeAction(recipeId: string): Promise<{ error: string }> {
  const userId = await signedInUserId();
  const db = await getDb();
  const found = await getRecipeForUser(db, userId, recipeId);
  if (!found) return { error: GONE };
  if (!can(found.access.role, 'editRecipes')) return { error: NOT_EDITOR };

  const files = await photoUrlsOfRecipes(db, [recipeId]);
  await deleteRecipe(db, recipeId);
  await getPhotoStorage().remove(files);
  revalidatePath(`/cookbooks/${found.recipe.cookbookId}`);
  revalidatePath('/');
  redirect(`/cookbooks/${found.recipe.cookbookId}` as Route);
}
