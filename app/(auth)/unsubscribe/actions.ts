'use server';

import { getDb } from '@/db/client';
import { setDigest } from '@/lib/digest/data';
import { verifyUnsubscribeToken } from '@/lib/digest/token';
import { DEFAULT_LOCALE } from '@/lib/i18n/config';

/**
 * Turns the weekly email off for whoever the link was made for, signed in or
 * not (COOK-31). The token arrives in the POST body (it lives in the URL
 * fragment), never in a URL or a log. A forged, tampered or malformed token
 * changes nothing; a valid one answers the same whether the email was on.
 */
export async function unsubscribeAction(token: string): Promise<{ status: 'done' | 'invalid' }> {
  const userId = verifyUnsubscribeToken(token);
  if (!userId) return { status: 'invalid' };
  await setDigest(await getDb(), userId, false, DEFAULT_LOCALE);
  return { status: 'done' };
}
