'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { getDb } from '@/db/client';
import { can } from '@/lib/access';
import { getRecipeForUser } from '@/lib/recipes/data';
import { isMarkKind, setRecipeMark, type RecipeMarkKind } from '@/lib/recipes/marks';
import { getT } from '@/lib/i18n/server';
import { getCurrentUser } from '@/lib/session';

export type MarkResult = { marks: RecipeMarkKind[] } | { error: string };

/**
 * Marks a recipe the caller can open as a favourite or "want to cook", or
 * takes the mark off. Marks are the caller's own: nobody else sees them.
 */
export async function setRecipeMarkAction(
  recipeId: string,
  kind: RecipeMarkKind,
  on: boolean
): Promise<MarkResult> {
  const user = await getCurrentUser();
  if (!user) redirect('/sign-in');
  const GONE = (await getT())('err.recipeGone');
  if (typeof recipeId !== 'string' || !isMarkKind(kind) || typeof on !== 'boolean') {
    return { error: GONE };
  }
  const db = await getDb();
  const found = await getRecipeForUser(db, user.id, recipeId);
  if (!found || !can(found.access.role, 'read')) return { error: GONE };
  // The write re-checks access itself, so a cookbook lost since the check
  // above gets no mark.
  const marks = await setRecipeMark(db, user.id, recipeId, kind, on);
  if (!marks) return { error: GONE };
  revalidatePath(`/recipes/${recipeId}`);
  revalidatePath(`/cookbooks/${found.recipe.cookbookId}`);
  revalidatePath('/');
  return { marks };
}
