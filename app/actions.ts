'use server';

import { revalidatePath } from 'next/cache';
import { cookies } from 'next/headers';
import { signOut } from '@/lib/auth';
import { isLocale, LOCALE_COOKIE } from '@/lib/i18n/config';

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
  revalidatePath('/', 'layout');
}
