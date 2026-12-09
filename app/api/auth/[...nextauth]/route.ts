import type { NextRequest } from 'next/server';
import { handlers } from '@/lib/auth';

export const { GET } = handlers;

/**
 * Auth.js's own magic-link request, `POST /api/auth/signin/nodemailer`, is
 * refused: links are sent only by the sign-in form's server action, which runs
 * the Turnstile check and the rate limits first. (That action calls Auth.js
 * directly, not through this route.) Every other POST (sign-out, CSRF) passes.
 */
export async function POST(request: NextRequest) {
  if (isEmailSignInRequest(request)) return new Response('Not found', { status: 404 });
  return handlers.POST(request);
}

function isEmailSignInRequest(request: Request): boolean {
  return /\/signin\/nodemailer\/?$/.test(new URL(request.url).pathname);
}
