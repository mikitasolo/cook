'use server';

import { headers } from 'next/headers';
import { unstable_rethrow } from 'next/navigation';
import { z } from 'zod';
import { signIn } from '@/lib/auth';
import { clientIp, emailKey, ipKey, rateLimit, retryAfterText } from '@/lib/rateLimit';
import { safeNextPath } from '@/lib/safeRedirect';
import { verifyTurnstileToken } from '@/lib/turnstile';

export type SignInState =
  | { status: 'idle' }
  | { status: 'invalid'; message: string }
  | { status: 'failed'; message: string; challenge?: true }
  | { status: 'sent'; email: string };

const emailSchema = z.email().max(254);

/** The Turnstile widget's action on the sign-in form; a token for any other is refused. */
const SIGN_IN_ACTION = 'sign-in';

/**
 * Sends a magic link: the sign-in form's submit, and the only way one is sent
 * (Auth.js's own `POST /api/auth/signin/nodemailer` is refused in its route).
 * In order, so a refused request sends nothing: the address is checked, then
 * the Turnstile token (`cf-turnstile-response`, absent while Turnstile is off),
 * then the per-IP and per-address limits, then Auth.js sends the email.
 */
export async function requestSignInLink(
  _previous: SignInState,
  formData: FormData
): Promise<SignInState> {
  const parsed = emailSchema.safeParse(
    String(formData.get('email') ?? '')
      .trim()
      .toLowerCase()
  );
  if (!parsed.success)
    return { status: 'invalid', message: 'Enter an email address like name@example.com' };

  const requestHeaders = await headers();
  const token = formData.get('cf-turnstile-response');
  const check = await verifyTurnstileToken(
    typeof token === 'string' ? token : null,
    clientIp(requestHeaders),
    SIGN_IN_ACTION
  );
  if (check === 'failed') {
    return {
      status: 'failed',
      challenge: true,
      message: 'We couldn’t check that you’re not a bot. Try again, or reload the page.',
    };
  }

  // The IP first: a flood across many addresses stops there without touching
  // each address's own budget.
  let limited = await rateLimit('signInIp', ipKey(requestHeaders));
  if (limited.ok) limited = await rateLimit('signInEmail', emailKey(parsed.data));
  if (!limited.ok) {
    return {
      status: 'failed',
      message: `Too many sign-in links asked for. Try again ${retryAfterText(limited.retryAfterSeconds)}.`,
    };
  }

  try {
    await signIn('nodemailer', {
      email: parsed.data,
      redirectTo: safeNextPath(formData.get('next')),
      redirect: false,
    });
  } catch (error) {
    unstable_rethrow(error);
    console.error('Sign-in link could not be sent'); // no address: logs carry no personal data
    return { status: 'failed', message: "We couldn't send the email. Try again in a minute." };
  }
  return { status: 'sent', email: parsed.data };
}
