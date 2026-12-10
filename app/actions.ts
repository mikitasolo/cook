'use server';

import { revalidatePath } from 'next/cache';
import { cookies } from 'next/headers';
import { getDb } from '@/db/client';
import { signOut } from '@/lib/auth';
import { setDigestLocale } from '@/lib/digest/data';
import { isLocale, LOCALE_COOKIE } from '@/lib/i18n/config';
import { getCurrentUser } from '@/lib/session';

export async function signOutAction() {
  await signOut({ redirectTo: '/sign-in' });
}

/** Remembers the language in this browser (a cookie, so the server renders it) and redraws. */
export async function setLocaleAction(locale: string) {
  if (!isLocale(locale)) return;
  (await cookies()).set(LOCALE_COOKIE, locale, {
    path: '/',
    maxAge: 60 * 60 * 24 * 365,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
  });
  // The weekly email (COOK-31) follows the language they now use.
  const user = await getCurrentUser();
  if (user) await setDigestLocale(await getDb(), user.id, locale);
  revalidatePath('/', 'layout');
}
