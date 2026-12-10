import { getClient } from '@sentry/nextjs';
import { POST as forwardToSentry } from '@sentry/nextjs/tunnel';
import { ipKey, rateLimit, tooManyRequests } from '@/lib/rateLimit';

export const runtime = 'nodejs';

/** An error report is a few KB; Sentry itself refuses envelopes over 1 MB. */
const MAX_ENVELOPE_BYTES = 1024 * 1024;

/**
 * The browser's Sentry tunnel (`SENTRY_TUNNEL_PATH` in `lib/sentry/config.ts`):
 * error reports come here, on our own origin, and are forwarded to Sentry. So the
 * CSP's `connect-src 'self'` covers them, ad blockers don't drop them, and Sentry
 * never sees the visitor's cookies or IP (the SDK forwards the envelope only,
 * and only for our own DSN). The path is the one `@sentry/nextjs` expects, so a
 * Vercel build uses this file instead of generating its own.
 *
 * Off (404) while server-side Sentry is off; rate-limited per IP, since anyone
 * can post here and each report spends the Sentry quota.
 */
export async function POST(request: Request): Promise<Response> {
  if (!getClient()) return new Response(null, { status: 404 });

  const limited = await rateLimit('errorReport', ipKey(request.headers));
  if (!limited.ok) return tooManyRequests(limited, 'Too many error reports.');

  if (Number(request.headers.get('content-length') ?? 0) > MAX_ENVELOPE_BYTES) {
    return new Response(null, { status: 413 });
  }
  return forwardToSentry(request);
}
