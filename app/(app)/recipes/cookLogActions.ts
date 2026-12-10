'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { getDb } from '@/db/client';
import { isForeignKeyViolation } from '@/lib/dbErrors';
import { can } from '@/lib/access';
import {
  addCookLog,
  canChangeLog,
  deleteCookLog,
  getCookLog,
  updateCookLog,
} from '@/lib/cookLog/data';
import { cookLogInputSchema, type CookLogInput } from '@/lib/cookLog/input';
import {
  lockCookLog,
  lockPhotoUrlsOfLog,
  PhotoNotAttachable,
  setLogPhotos,
} from '@/lib/photos/data';
import { getPhotoStorage } from '@/lib/photos/storage';
import { getRecipeForUser } from '@/lib/recipes/data';
import { fieldErrors, type FieldErrors } from '@/lib/recipes/types';
import { getT } from '@/lib/i18n/server';
import { getCurrentUser } from '@/lib/session';

export type CookLogResult = { ok: true } | { ok: false; error: string; fieldErrors?: FieldErrors };

const GONE = 'cooklog.err.gone';
const NOT_YOURS = 'cooklog.err.notYours';
const PHOTO_GONE = 'err.photoGone';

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
  const t = await getT();
  const db = await getDb();
  const found = await getRecipeForUser(db, userId, recipeId);
  if (!found || !can(found.access.role, 'log')) return { ok: false, error: t(GONE) };

  const parsed = cookLogInputSchema().safeParse(input);
  if (!parsed.success)
    return {
      ok: false,
      error: t('cooklog.err.check'),
      fieldErrors: fieldErrors(parsed.error, t.text),
    };

  const { photos, ...values } = parsed.data;
  try {
    await db.transaction(async (tx) => {
      const created = await addCookLog(tx, { recipeId, userId, ...values });
      // The new entry is the caller's own, so they may attach to it (canChangeLog).
      await setLogPhotos(tx, { cookLogId: created.id, actorId: userId, photoIds: photos });
    });
  } catch (error) {
    if (error instanceof PhotoNotAttachable) return { ok: false, error: t(PHOTO_GONE) };
    // The recipe was deleted after the check above (its delete holds the row lock).
    if (isForeignKeyViolation(error)) return { ok: false, error: t(GONE) };
    throw error;
  }
  revalidatePath(`/recipes/${recipeId}`);
  revalidatePath(`/cookbooks/${found.recipe.cookbookId}`);
  return { ok: true };
}

export async function updateCookLogAction(
  logId: string,
  input: CookLogInput
): Promise<CookLogResult> {
  const userId = await signedInUserId();
  const t = await getT();
  const db = await getDb();
  const log = await getCookLog(db, logId);
  const found = log && (await getRecipeForUser(db, userId, log.recipeId));
  if (!log || !found) return { ok: false, error: t(GONE) };
  if (!canChangeLog(log, userId, found.access.role, 'edit'))
    return { ok: false, error: t(NOT_YOURS) };

  const parsed = cookLogInputSchema().safeParse(input);
  if (!parsed.success)
    return {
      ok: false,
      error: t('cooklog.err.check'),
      fieldErrors: fieldErrors(parsed.error, t.text),
    };

  const { photos, ...values } = parsed.data;
  let dropped: string[] | null;
  try {
    dropped = await db.transaction(async (tx) => {
      // Re-check under the entry's lock: deleted since the check above → gone.
      if (!(await lockCookLog(tx, logId))) return null;
      await updateCookLog(tx, logId, values);
      return setLogPhotos(tx, { cookLogId: logId, actorId: userId, photoIds: photos });
    });
  } catch (error) {
    if (error instanceof PhotoNotAttachable) return { ok: false, error: t(PHOTO_GONE) };
    throw error;
  }
  if (dropped === null) return { ok: false, error: t(GONE) };
  // Free removed photos' files only once the save has committed.
  await getPhotoStorage().remove(dropped);
  revalidatePath(`/recipes/${log.recipeId}`);
  revalidatePath(`/cookbooks/${found.recipe.cookbookId}`);
  return { ok: true };
}

export async function deleteCookLogAction(logId: string): Promise<CookLogResult> {
  const userId = await signedInUserId();
  const t = await getT();
  const db = await getDb();
  const log = await getCookLog(db, logId);
  const found = log && (await getRecipeForUser(db, userId, log.recipeId));
  if (!log || !found) return { ok: false, error: t(GONE) };
  if (!canChangeLog(log, userId, found.access.role, 'delete'))
    return { ok: false, error: t(NOT_YOURS) };

  const files = await db.transaction(async (tx) => {
    const urls = await lockPhotoUrlsOfLog(tx, logId);
    await deleteCookLog(tx, logId);
    return urls;
  });
  await getPhotoStorage().remove(files);
  revalidatePath(`/recipes/${log.recipeId}`);
  revalidatePath(`/cookbooks/${found.recipe.cookbookId}`);
  return { ok: true };
}
