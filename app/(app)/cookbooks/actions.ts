'use server';

import type { Route } from 'next';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { getDb } from '@/db/client';
import { authorizeCookbook } from '@/lib/access';
import { confirmsName, cookbookNameSchema } from '@/lib/cookbookName';
import { createCookbook, deleteCookbook, renameCookbook } from '@/lib/cookbooks';
import { lockPhotoUrlsOfCookbook } from '@/lib/photos/data';
import { getPhotoStorage } from '@/lib/photos/storage';
import { getT } from '@/lib/i18n/server';
import { getCurrentUser } from '@/lib/session';

export type FormState = { error: string | null };

async function signedInUserId(): Promise<string> {
  const user = await getCurrentUser();
  if (!user) redirect('/sign-in');
  return user.id;
}

export async function createCookbookAction(
  _previous: FormState,
  formData: FormData
): Promise<FormState> {
  const userId = await signedInUserId();
  const t = await getT();
  const name = cookbookNameSchema.safeParse(String(formData.get('name') ?? ''));
  if (!name.success) return { error: t.text(name.error.issues[0]?.message ?? 'Give it a name') };

  const cookbook = await createCookbook(await getDb(), userId, name.data);
  revalidatePath('/');
  redirect(`/cookbooks/${cookbook.id}` as Route);
}

export async function renameCookbookAction(
  _previous: FormState,
  formData: FormData
): Promise<FormState> {
  const userId = await signedInUserId();
  const db = await getDb();
  const t = await getT();
  const cookbookId = String(formData.get('cookbookId') ?? '');
  const result = await authorizeCookbook(db, userId, cookbookId, 'manage');
  if (!result.ok)
    return { error: result.reason === 'forbidden' ? t('err.ownerOnly') : t('err.gone') };

  const name = cookbookNameSchema.safeParse(String(formData.get('name') ?? ''));
  if (!name.success) return { error: t.text(name.error.issues[0]?.message ?? 'Give it a name') };

  await renameCookbook(db, cookbookId, name.data);
  revalidatePath('/');
  revalidatePath(`/cookbooks/${cookbookId}`);
  return { error: null };
}

export async function deleteCookbookAction(
  _previous: FormState,
  formData: FormData
): Promise<FormState> {
  const userId = await signedInUserId();
  const db = await getDb();
  const t = await getT();
  const cookbookId = String(formData.get('cookbookId') ?? '');
  const result = await authorizeCookbook(db, userId, cookbookId, 'manage');
  if (!result.ok)
    return { error: result.reason === 'forbidden' ? t('err.ownerOnly') : t('err.gone') };

  if (!confirmsName(String(formData.get('confirmation') ?? ''), result.access.cookbook.name)) {
    return { error: t('cookbook.err.confirm') };
  }

  // Every recipe's and log entry's photos; rows cascade, files go after commit.
  const files = await db.transaction(async (tx) => {
    const urls = await lockPhotoUrlsOfCookbook(tx, cookbookId);
    await deleteCookbook(tx, cookbookId);
    return urls;
  });
  await getPhotoStorage().remove(files);
  revalidatePath('/');
  redirect('/');
}
