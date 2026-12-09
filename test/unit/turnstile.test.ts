import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { turnstileKeys } from '@/lib/env';
import { MAX_TOKEN_LENGTH, SITEVERIFY_URL, verifyTurnstileToken } from '@/lib/turnstile';

const fetchMock = vi.fn();

beforeEach(() => {
  vi.stubEnv('TURNSTILE_SITE_KEY', 'site-key');
  vi.stubEnv('TURNSTILE_SECRET_KEY', 'secret-key');
  vi.stubGlobal('fetch', fetchMock);
  fetchMock.mockReset();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const answer = (status: number, body: unknown) =>
  fetchMock.mockResolvedValue(new Response(JSON.stringify(body), { status }));

describe('turnstileKeys', () => {
  it('is all or nothing', () => {
    expect(turnstileKeys()).toEqual({ siteKey: 'site-key', secretKey: 'secret-key' });
    vi.stubEnv('TURNSTILE_SECRET_KEY', '');
    expect(() => turnstileKeys()).toThrow('Set both');
    vi.stubEnv('TURNSTILE_SITE_KEY', '');
    expect(turnstileKeys()).toBeNull();
  });
});

describe('verifyTurnstileToken', () => {
  it('skips the check while Turnstile is off', async () => {
    vi.stubEnv('TURNSTILE_SITE_KEY', '');
    vi.stubEnv('TURNSTILE_SECRET_KEY', '');
    expect(await verifyTurnstileToken(null, null, 'sign-in')).toBe('skipped');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('passes a token Cloudflare accepts, sending the secret and the IP', async () => {
    answer(200, { success: true, action: 'sign-in' });
    expect(await verifyTurnstileToken('tok', '203.0.113.7', 'sign-in')).toBe('passed');
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(SITEVERIFY_URL);
    const sent = new URLSearchParams(init.body);
    expect(Object.fromEntries(sent)).toEqual({
      secret: 'secret-key',
      response: 'tok',
      remoteip: '203.0.113.7',
    });
  });

  it('refuses a token Cloudflare refuses, a missing one included, logging no token', async () => {
    answer(200, { success: false, 'error-codes': ['invalid-input-response'] });
    expect(await verifyTurnstileToken('secret-token-value', null, 'sign-in')).toBe('failed');
    answer(200, { success: false, 'error-codes': ['missing-input-response'] });
    expect(await verifyTurnstileToken(null, null, 'sign-in')).toBe('failed');
    expect(new URLSearchParams(fetchMock.mock.calls[1][1].body).get('response')).toBe('');
    expect(JSON.stringify(vi.mocked(console.warn).mock.calls)).not.toContain('secret-token');
  });

  it('refuses a token solved for another widget action', async () => {
    answer(200, { success: true, action: 'something-else' });
    expect(await verifyTurnstileToken('tok', null, 'sign-in')).toBe('failed');
    answer(200, { success: true });
    expect(await verifyTurnstileToken('tok', null, 'sign-in')).toBe('failed');
  });

  it('refuses an over-long token without sending it', async () => {
    expect(await verifyTurnstileToken('x'.repeat(MAX_TOKEN_LENGTH + 1), null, 'sign-in')).toBe(
      'failed'
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('goes ahead when Cloudflare gives no verdict', async () => {
    answer(503, {});
    expect(await verifyTurnstileToken('tok', null, 'sign-in')).toBe('unavailable');
    answer(200, { success: false, 'error-codes': ['internal-error'] });
    expect(await verifyTurnstileToken('tok', null, 'sign-in')).toBe('unavailable');
    answer(200, { success: false, 'error-codes': ['invalid-input-secret'] });
    expect(await verifyTurnstileToken('tok', null, 'sign-in')).toBe('unavailable');
    fetchMock.mockResolvedValue(new Response('<html>', { status: 200 }));
    expect(await verifyTurnstileToken('tok', null, 'sign-in')).toBe('unavailable');
    fetchMock.mockRejectedValue(new TypeError('fetch failed'));
    expect(await verifyTurnstileToken('tok', null, 'sign-in')).toBe('unavailable');
    fetchMock.mockRejectedValue(Object.assign(new Error('slow'), { name: 'TimeoutError' }));
    expect(await verifyTurnstileToken('tok', null, 'sign-in')).toBe('unavailable');
    expect(vi.mocked(console.error).mock.calls.map(([line]) => JSON.parse(line).reason)).toEqual([
      'http_503',
      'internal-error',
      'invalid-input-secret',
      'unreadable_200',
      'network',
      'timeout',
    ]);
  });
});
