'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { getDb } from '@/db/client';
import { can } from '@/lib/access';
import { addCookLog } from '@/lib/cookLog/data';
import { cookLogInputSchema } from '@/lib/cookLog/input';
import { isForeignKeyViolation } from '@/lib/dbErrors';
import { getT } from '@/lib/i18n/server';
import {
  addToPlan,
  getPlanEntry,
  lockPlanEntry,
  markPlanEntryCooked,
  removeFromPlan,
} from '@/lib/mealPlan/data';
import { isPlanDay } from '@/lib/mealPlan/week';
import { getRecipeForUser } from '@/lib/recipes/data';
import { getCurrentUser } from '@/lib/session';

export type PlanResult =
  /** `already`: "Cooked it" found the entry logged before, and logged nothing more. */
  { ok: true; already?: boolean } | { ok: false; error: string };

async function signedInUserId(): Promise<string> {
  const user = await getCurrentUser();
  if (!user) redirect('/sign-in');
  return user.id;
}

async function gone(): Promise<PlanResult> {
  return { ok: false, error: (await getT())('plan.error.gone') };
}

/**
 * Puts a recipe the caller can open on a day of their own plan. Anyone who can
 * open the cookbook may plan its recipes, viewers included; nobody else sees
 * the plan.
 */
export async function addToPlanAction(recipeId: string, day: string): Promise<PlanResult> {
  const userId = await signedInUserId();
  if (typeof recipeId !== 'string') return gone();
  if (!isPlanDay(day)) return { ok: false, error: (await getT())('plan.error.day') };
  const db = await getDb();
  const found = await getRecipeForUser(db, userId, recipeId);
  if (!found || !can(found.access.role, 'read')) return gone();
  // The insert re-checks access itself, so a cookbook lost since the check
  // above gets no entry.
  if (!(await addToPlan(db, userId, recipeId, day))) return gone();
  revalidatePath('/plan');
  return { ok: true };
}

/** Takes one of the caller's own entries off their plan. */
export async function removeFromPlanAction(entryId: string): Promise<PlanResult> {
  const userId = await signedInUserId();
  if (typeof entryId !== 'string') return gone();
  const db = await getDb();
  if (!(await removeFromPlan(db, userId, entryId))) return gone();
  revalidatePath('/plan');
  return { ok: true };
}

/**
 * "Cooked": turns one of the caller's planned days into a cook log entry on
 * that day, with no rating or notes (they can add those on the recipe). Only
 * once per entry: a second tap changes nothing. A day still in the future
 * can't be logged, as in the cook log itself.
 */
export async function cookFromPlanAction(entryId: string): Promise<PlanResult> {
  const userId = await signedInUserId();
  if (typeof entryId !== 'string') return gone();
  const t = await getT();
  const db = await getDb();
  const entry = await getPlanEntry(db, userId, entryId);
  const found = entry && (await getRecipeForUser(db, userId, entry.recipeId));
  if (!entry || !found || !can(found.access.role, 'log')) return gone();
  if (entry.cookLogId) return { ok: true, already: true };

  const parsed = cookLogInputSchema().safeParse({ cookedOn: entry.day, rating: null, notes: '' });
  if (!parsed.success) return { ok: false, error: t('plan.error.future') };

  let result: 'logged' | 'cooked' | 'gone';
  try {
    result = await db.transaction(async (tx) => {
      // Re-check under the entry's lock: removed, or access lost, since →
      // gone; logged by a tap that won the race → nothing more to do.
      const state = await lockPlanEntry(tx, userId, entryId);
      if (state === null) return 'gone';
      if (state === 'cooked') return 'cooked';
      const log = await addCookLog(tx, {
        recipeId: entry.recipeId,
        userId,
        cookedOn: parsed.data.cookedOn,
        rating: null,
        notes: null,
      });
      await markPlanEntryCooked(tx, entryId, log.id);
      return 'logged';
    });
  } catch (error) {
    // The recipe was deleted after the check above.
    if (isForeignKeyViolation(error)) return gone();
    throw error;
  }
  if (result === 'gone') return gone();
  if (result === 'cooked') return { ok: true, already: true };
  revalidatePath('/plan');
  revalidatePath(`/recipes/${entry.recipeId}`);
  revalidatePath(`/cookbooks/${found.recipe.cookbookId}`);
  return { ok: true };
}
