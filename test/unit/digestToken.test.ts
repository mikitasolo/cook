import { afterEach, describe, expect, it, vi } from 'vitest';
import { unsubscribeToken, verifyUnsubscribeToken } from '@/lib/digest/token';
import { UNSUBSCRIBE_TOKEN_FORMAT } from '@/lib/digest/tokenFormat';

const ID = '7f1c2d3e-0000-4000-8000-123456789abc';
const OTHER = '11111111-2222-4333-8444-555555555555';

afterEach(() => vi.unstubAllEnvs());

describe('unsubscribe tokens', () => {
  it('verify to the person they were made for, in the shape the page checks', () => {
    const token = unsubscribeToken(ID);
    expect(token).toMatch(UNSUBSCRIBE_TOKEN_FORMAT);
    expect(verifyUnsubscribeToken(token)).toBe(ID);
  });

  it('refuse someone else’s id under my signature', () => {
    const [, mac] = unsubscribeToken(ID).split('.');
    expect(verifyUnsubscribeToken(`${Buffer.from(OTHER).toString('base64url')}.${mac}`)).toBeNull();
  });

  it('refuse a tampered, malformed or non-string token', () => {
    const token = unsubscribeToken(ID);
    const flipped = token.slice(0, -2) + (token.at(-2) === 'A' ? 'B' : 'A') + token.at(-1);
    for (const bad of [flipped, '', 'abc', `${token}x`, `.${token.split('.')[1]}`, null, 42]) {
      expect(verifyUnsubscribeToken(bad)).toBeNull();
    }
  });

  it('stop working when AUTH_SECRET changes', () => {
    vi.stubEnv('AUTH_SECRET', 'first-secret');
    const token = unsubscribeToken(ID);
    vi.stubEnv('AUTH_SECRET', 'second-secret');
    expect(verifyUnsubscribeToken(token)).toBeNull();
  });
});
