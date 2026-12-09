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
import { getCurrentUser } from '@/lib/session';

export type SaveRecipeResult = { error: string; fieldErrors?: FieldErrors };

const GONE = "This recipe isn't available any more.";
const NOT_EDITOR = 'Only the owner and editors of this cookbook can change its recipes.';
const INVALID = 'Some fields need a look.';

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

  const recipe = await createRecipe(db, cookbookId, userId, parsed.data);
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

  await updateRecipe(db, recipeId, parsed.data);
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

  await deleteRecipe(db, recipeId);
  revalidatePath(`/cookbooks/${found.recipe.cookbookId}`);
  revalidatePath('/');
  redirect(`/cookbooks/${found.recipe.cookbookId}` as Route);
}
