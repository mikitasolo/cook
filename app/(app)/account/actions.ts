'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { getDb } from '@/db/client';
import { deleteAccount } from '@/lib/account';
import { confirmsAccountDeletion, DELETE_ACCOUNT_PHRASE } from '@/lib/accountDeletion';
import { signOut } from '@/lib/auth';
import { setDigest } from '@/lib/digest/data';
import { getLocale } from '@/lib/i18n/server';
import { getPhotoStorage } from '@/lib/photos/storage';
import { getCurrentUser } from '@/lib/session';
import { getT } from '@/lib/i18n/server';

export type DeleteAccountState = { error: string | null };

/**
 * Deletes the caller's own account (COOK-22), once they've typed the phrase.
 * Their sessions go with the user row, so every device is signed out; this
 * one's cookie is cleared on the way to the sign-in page.
 */
export async function deleteAccountAction(
  _previous: DeleteAccountState,
  formData: FormData
): Promise<DeleteAccountState> {
  const user = await getCurrentUser();
  if (!user) redirect('/sign-in');

  if (!confirmsAccountDeletion(String(formData.get('confirmation') ?? ''))) {
    return { error: (await getT())('account.typePhrase', { phrase: DELETE_ACCOUNT_PHRASE }) };
  }

  const deleted = await deleteAccount(await getDb(), user.id);
  // Files only after the rows are gone for good. The account is gone either
  // way, so a store failure still ends in signing out; the log says how many
  // files were left, never which.
  if (deleted?.files.length) {
    try {
      await getPhotoStorage().remove(deleted.files);
    } catch (error) {
      console.error(
        JSON.stringify({
          event: 'account_files_not_freed',
          count: deleted.files.length,
          error: error instanceof Error ? error.name : 'unknown',
        })
      );
    }
  }
  await signOut({ redirectTo: '/sign-in?deleted=1' });
  return { error: null };
}

/**
 * Turns the caller's own weekly email on or off (COOK-31). It speaks the
 * language they're using now; a later language switch follows (setLocaleAction).
 */
export async function setDigestAction(on: boolean): Promise<{ ok: boolean }> {
  const user = await getCurrentUser();
  if (!user) redirect('/sign-in?next=%2Faccount');
  if (typeof on !== 'boolean') return { ok: false };
  await setDigest(await getDb(), user.id, on, await getLocale());
  revalidatePath('/account');
  return { ok: true };
}
