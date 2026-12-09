'use server';

import { unstable_rethrow } from 'next/navigation';
import { z } from 'zod';
import { signIn } from '@/lib/auth';
import { safeNextPath } from '@/lib/safeRedirect';

export type SignInState =
  | { status: 'idle' }
  | { status: 'invalid'; message: string }
  | { status: 'failed'; message: string }
  | { status: 'sent'; email: string };

const emailSchema = z.email().max(254);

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
