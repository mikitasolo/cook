import 'server-only';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { authSecret } from '@/lib/env';
import { UNSUBSCRIBE_TOKEN_FORMAT } from './tokenFormat';

/*
 * The weekly email's unsubscribe link (COOK-31): `/unsubscribe#<token>`, so it
 * works without signing in. The token is the person's id and an HMAC-SHA256 of
 * it under `AUTH_SECRET` (with its own label, so it can't stand in for any
 * other signature made with that secret). It can only ever turn the email off.
 * Like an invite token it lives in the URL fragment, which browsers never
 * send, so it never reaches a request log or a Referer; never log it.
 * Rotating `AUTH_SECRET` retires every link already sent.
 */

const LABEL = 'cook:digest-unsubscribe:v1:';

function mac(userId: string): Buffer {
  return createHmac('sha256', authSecret())
    .update(LABEL + userId)
    .digest();
}

export function unsubscribeToken(userId: string): string {
  return `${Buffer.from(userId).toString('base64url')}.${mac(userId).toString('base64url')}`;
}

/** The person a token was made for, or null for anything malformed, tampered with or forged. */
export function verifyUnsubscribeToken(token: unknown): string | null {
  if (typeof token !== 'string') return null;
  const match = UNSUBSCRIBE_TOKEN_FORMAT.exec(token);
  if (!match) return null;
  const userId = Buffer.from(match[1], 'base64url').toString('utf8');
  // The id must round-trip exactly: no second encoding of the same token.
  if (!userId || Buffer.from(userId).toString('base64url') !== match[1]) return null;
  const given = Buffer.from(match[2], 'base64url');
  const expected = mac(userId);
  return given.length === expected.length && timingSafeEqual(given, expected) ? userId : null;
}
