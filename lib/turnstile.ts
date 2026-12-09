import 'server-only';
import { turnstileKeys } from '@/lib/env';

/**
 * Cloudflare Turnstile, the bot check on the sign-in form. The widget
 * (`components/TurnstileWidget.tsx`) hands the browser a one-time token; the
 * sign-in action checks it here, with Cloudflare's `siteverify`, before any
 * email is sent. Off while the keys are unset (`turnstileKeys`).
 *
 * Failure policy follows who controls the cause. The visitor controls only the
 * token, so a token Cloudflare refuses (a missing one included) is refused.
 * When Cloudflare can't give a verdict (unreachable, slow, a 5xx, an answer we
 * can't read, its own `internal-error`, or a secret it doesn't recognise),
 * sign-in goes ahead and one `turnstile_unavailable` line is logged: the
 * sign-in rate limits (fail-closed) stay the backstop. A wrong secret is ours to
 * fix, so it's logged at error level; it must not lock the family out meanwhile.
 *
 * Logs carry the outcome and Cloudflare's error codes, never the token, the IP
 * or the address being signed in.
 */

export const SITEVERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

/** How long sign-in waits for Cloudflare before going ahead without a verdict. */
export const VERIFY_TIMEOUT_MS = 3_000;

/** Cloudflare's cap on a token's length; anything longer is refused unsent. */
export const MAX_TOKEN_LENGTH = 2048;

/** Error codes that aren't about the token: Cloudflare's failure, or our own config. */
const NOT_A_VERDICT = new Set(['internal-error', 'missing-input-secret', 'invalid-input-secret']);

export type TurnstileOutcome = 'skipped' | 'passed' | 'failed' | 'unavailable';

function unavailable(reason: string): 'unavailable' {
  console.error(JSON.stringify({ event: 'turnstile_unavailable', reason }));
  return 'unavailable';
}

function refused(errorCodes: string[]): 'failed' {
  console.warn(JSON.stringify({ event: 'turnstile_refused', errorCodes }));
  return 'failed';
}

/** Cloudflare's error codes, kept only if they look like one. */
function errorCodes(body: Record<string, unknown>): string[] {
  const codes = body['error-codes'];
  return Array.isArray(codes)
    ? codes.filter(
        (code): code is string => typeof code === 'string' && /^[a-z-]{1,64}$/.test(code)
      )
    : [];
}

/**
 * Check a sign-in form's token. `remoteIp`, when known, goes to Cloudflare as a
 * signal (it already saw the visitor when it served the widget).
 */
export async function verifyTurnstileToken(
  token: string | null,
  remoteIp: string | null,
  /** The widget's `action`: a token solved for another one is refused. */
  expectedAction: string
): Promise<TurnstileOutcome> {
  const keys = turnstileKeys();
  if (!keys) return 'skipped';

  // A missing token still goes to Cloudflare, as an empty one: healthy, it
  // refuses it; down, it can't answer, and sign-in goes ahead. The browser
  // sends none when Cloudflare's script couldn't load, which is what an outage
  // looks like from there, and refusing it locally would lock everyone out.
  const response = token ?? '';
  if (response.length > MAX_TOKEN_LENGTH) return refused(['invalid-input-response']);

  const form = new URLSearchParams({ secret: keys.secretKey, response });
  if (remoteIp) form.set('remoteip', remoteIp);

  let status: number;
  let body: unknown;
  try {
    const res = await fetch(SITEVERIFY_URL, {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(VERIFY_TIMEOUT_MS),
    });
    status = res.status;
    if (status >= 500) return unavailable(`http_${status}`);
    body = await res.json().catch(() => null);
  } catch (error) {
    // Only the kind: a fetch error can quote the request it failed on.
    return unavailable(
      error instanceof Error && error.name === 'TimeoutError' ? 'timeout' : 'network'
    );
  }

  if (
    typeof body !== 'object' ||
    body === null ||
    typeof (body as never)['success'] !== 'boolean'
  ) {
    return unavailable(`unreadable_${status}`);
  }
  const result = body as Record<string, unknown>;
  if (result.success === true) {
    return result.action === expectedAction ? 'passed' : refused(['action-mismatch']);
  }

  const codes = errorCodes(result);
  if (codes.length > 0 && codes.every((code) => NOT_A_VERDICT.has(code))) {
    return unavailable(codes.join(','));
  }
  return refused(codes);
}
