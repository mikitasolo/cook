import 'server-only';
import { cookies, headers } from 'next/headers';
import { LOCALE_COOKIE, resolveLocale, type Locale } from './config';
import { translator, type Translate } from './translate';

/** This request's language: the cookie, else Accept-Language, else English. */
export async function getLocale(): Promise<Locale> {
  const [jar, h] = await Promise.all([cookies(), headers()]);
  return resolveLocale(jar.get(LOCALE_COOKIE)?.value, h.get('accept-language'));
}

/** The translator for server components, actions and metadata. */
export async function getT(): Promise<Translate> {
  return translator(await getLocale());
}
