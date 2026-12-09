'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { getDb } from '@/db/client';
import { can } from '@/lib/access';
import {
  addCookLog,
  canChangeLog,
  deleteCookLog,
  getCookLog,
  updateCookLog,
} from '@/lib/cookLog/data';
import { cookLogInputSchema, type CookLogInput } from '@/lib/cookLog/input';
import { getRecipeForUser } from '@/lib/recipes/data';
import { fieldErrors, type FieldErrors } from '@/lib/recipes/types';
import { getCurrentUser } from '@/lib/session';

export type CookLogResult = { ok: true } | { ok: false; error: string; fieldErrors?: FieldErrors };

const GONE = "This isn't available any more.";
const NOT_YOURS = 'You can only change your own entries.';

async function signedInUserId(): Promise<string> {
  const user = await getCurrentUser();
  if (!user) redirect('/sign-in');
  return user.id;
}

/** "I cooked this": anyone who can open the recipe's cookbook, viewers included. */
export async function addCookLogAction(
  recipeId: string,
  input: CookLogInput
): Promise<CookLogResult> {
  const userId = await signedInUserId();
  const db = await getDb();
  const found = await getRecipeForUser(db, userId, recipeId);
  if (!found || !can(found.access.role, 'log')) return { ok: false, error: GONE };

  const parsed = cookLogInputSchema().safeParse(input);
  if (!parsed.success)
    return {
      ok: false,
      error: 'Check the highlighted fields.',
      fieldErrors: fieldErrors(parsed.error),
    };

  await addCookLog(db, { recipeId, userId, ...parsed.data });
  revalidatePath(`/recipes/${recipeId}`);
  revalidatePath(`/cookbooks/${found.recipe.cookbookId}`);
  return { ok: true };
}

export async function updateCookLogAction(
  logId: string,
  input: CookLogInput
): Promise<CookLogResult> {
  const userId = await signedInUserId();
  const db = await getDb();
  const log = await getCookLog(db, logId);
  const found = log && (await getRecipeForUser(db, userId, log.recipeId));
  if (!log || !found) return { ok: false, error: GONE };
  if (!canChangeLog(log, userId, found.access.role, 'edit')) return { ok: false, error: NOT_YOURS };

  const parsed = cookLogInputSchema().safeParse(input);
  if (!parsed.success)
    return {
      ok: false,
      error: 'Check the highlighted fields.',
      fieldErrors: fieldErrors(parsed.error),
    };

  await updateCookLog(db, logId, parsed.data);
  revalidatePath(`/recipes/${log.recipeId}`);
  revalidatePath(`/cookbooks/${found.recipe.cookbookId}`);
  return { ok: true };
}

export async function deleteCookLogAction(logId: string): Promise<CookLogResult> {
  const userId = await signedInUserId();
  const db = await getDb();
  const log = await getCookLog(db, logId);
  const found = log && (await getRecipeForUser(db, userId, log.recipeId));
  if (!log || !found) return { ok: false, error: GONE };
  if (!canChangeLog(log, userId, found.access.role, 'delete'))
    return { ok: false, error: NOT_YOURS };

  await deleteCookLog(db, logId);
  revalidatePath(`/recipes/${log.recipeId}`);
  revalidatePath(`/cookbooks/${found.recipe.cookbookId}`);
  return { ok: true };
}
