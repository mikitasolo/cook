import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  __setLimiters,
  clientIp,
  emailKey,
  ipBucket,
  ipKey,
  LIMITS,
  limiterPrefix,
  rateLimit,
  retryAfterText,
  storedKey,
  tooManyRequests,
  userKey,
  type Limiter,
} from '@/lib/rateLimit';

afterEach(() => {
  __setLimiters(null);
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

function fake(answer: Awaited<ReturnType<Limiter['limit']>> | Error): Limiter & {
  limit: ReturnType<typeof vi.fn>;
} {
  return {
    limit: vi.fn(async () => {
      if (answer instanceof Error) throw answer;
      return answer;
    }),
  };
}

describe('rateLimit', () => {
  it('allows everything when no store is configured', async () => {
    vi.stubEnv('UPSTASH_REDIS_REST_URL', '');
    vi.stubEnv('KV_REST_API_URL', '');
    vi.stubEnv('VERCEL_ENV', '');
    expect(await rateLimit('signInEmail', emailKey('ann@example.com'))).toEqual({ ok: true });
  });

  it('says a deployment has limiting off, once', async () => {
    vi.stubEnv('UPSTASH_REDIS_REST_URL', '');
    vi.stubEnv('KV_REST_API_URL', '');
    vi.stubEnv('VERCEL_ENV', 'production');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    await rateLimit('upload', userKey('u1'));
    __setLimiters(null);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('rate limiting is off'));
  });

  it('builds real limiters from either credential name', async () => {
    vi.stubEnv('UPSTASH_REDIS_REST_URL', '');
    vi.stubEnv('KV_REST_API_URL', 'https://redis.test');
    vi.stubEnv('KV_REST_API_TOKEN', 'token');
    const fetch = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('offline'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    // Unreachable store, fail-open limiter: allowed, and Redis was asked.
    expect(await rateLimit('upload', userKey('u1'))).toEqual({ ok: true });
    expect(fetch).toHaveBeenCalled();
    expect(String(fetch.mock.calls[0][0])).toMatch(/^https:\/\/redis\.test/);
  });

  it('turns a request away with the seconds until the window resets, logging no key', async () => {
    __setLimiters({ signInEmail: fake({ success: false, reset: Date.now() + 90_000 }) });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const result = await rateLimit('signInEmail', emailKey('ann@example.com'));
    expect(result.ok).toBe(false);
    expect(!result.ok && result.retryAfterSeconds).toBeGreaterThanOrEqual(89);
    expect(JSON.parse(warn.mock.calls[0][0])).toEqual({
      event: 'rate_limited',
      name: 'signInEmail',
      keyKind: 'email',
    });
    expect(JSON.stringify(warn.mock.calls)).not.toContain('ann@');
  });

  it('applies each limiter’s policy when the store throws or times out', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const thrown = Object.assign(new Error('command was: ["evalsha","rl:x:ann@example.com"]'), {
      name: 'UpstashError',
    });
    __setLimiters({
      signInEmail: fake(thrown),
      signInIp: fake({ success: true, reset: 0, reason: 'timeout' }),
      upload: fake(thrown),
      inviteJoin: fake({ success: true, reset: 0, reason: 'timeout' }),
    });
    expect((await rateLimit('signInEmail', emailKey('ann@example.com'))).ok).toBe(false);
    expect((await rateLimit('signInIp', ipKey(new Headers()))).ok).toBe(false);
    expect((await rateLimit('upload', userKey('u1'))).ok).toBe(true);
    expect((await rateLimit('inviteJoin', userKey('u1'))).ok).toBe(true);
    expect(JSON.stringify(error.mock.calls)).not.toContain('ann@');
    expect(JSON.parse(error.mock.calls[0][0])).toMatchObject({
      event: 'rate_limit_store_error',
      policy: 'fail-closed',
      reason: 'UpstashError',
    });
  });

  it('hands Redis a hash of the key, never an address or IP', async () => {
    const limiter = fake({ success: true, reset: 0 });
    __setLimiters({ signInEmail: limiter, signInIp: limiter });
    await rateLimit('signInEmail', emailKey(' Ann@Example.com '));
    await rateLimit('signInIp', ipKey(new Headers({ 'x-forwarded-for': '203.0.113.7' })));
    const [[email], [ip]] = limiter.limit.mock.calls as string[][];
    expect(email).toBe(storedKey(emailKey('ann@example.com')));
    expect(email).not.toContain('ann');
    expect(ip).not.toContain('203.0.113.7');
    // Different kinds never share a bucket.
    expect(storedKey(userKey('x'))).not.toBe(storedKey(emailKey('x')));
  });

  it('keeps the sign-in limiters fail-closed and the rest fail-open', () => {
    expect(LIMITS.signInEmail.policy).toBe('fail-closed');
    expect(LIMITS.signInIp.policy).toBe('fail-closed');
    expect(LIMITS.upload.policy).toBe('fail-open');
    expect(LIMITS.inviteJoin.policy).toBe('fail-open');
  });
});

describe('helpers', () => {
  it('namespaces every limiter under cook:, apart from Wishlist in the shared database', () => {
    for (const name of Object.keys(LIMITS) as (keyof typeof LIMITS)[]) {
      expect(limiterPrefix(name)).toBe(`cook:rl:${name}`);
    }
  });

  it('reads the client IP from the first forwarded hop', () => {
    expect(clientIp(new Headers({ 'x-forwarded-for': ' 203.0.113.7 , 10.0.0.1' }))).toBe(
      '203.0.113.7'
    );
    expect(clientIp(new Headers({ 'x-real-ip': '198.51.100.2' }))).toBe('198.51.100.2');
    expect(clientIp(new Headers())).toBeNull();
    expect(ipKey(new Headers()).value).toBe('unknown');
  });

  it('keys an address on its inbox: +tags dropped, Gmail’s dots too', () => {
    const same = (a: string, b: string) => expect(emailKey(a)).toEqual(emailKey(b));
    same('Ann+cook@Example.com', 'ann@example.com');
    same('a.n.n+1@googlemail.com', 'ann@gmail.com');
    expect(emailKey('a.nn@example.com')).not.toEqual(emailKey('ann@example.com'));
    expect(emailKey('+x@example.com').value).toBe('+x@example.com');
  });

  it('keys IPv6 on its /64 and IPv4 as is', () => {
    expect(ipBucket('203.0.113.7')).toBe('203.0.113.7');
    expect(ipBucket('2001:db8:0:12:aaaa::1')).toBe('2001:db8:0:12::/64');
    expect(ipBucket('2001:DB8:0000:0012:ffff:1:2:3')).toBe('2001:db8:0:12::/64');
    expect(ipBucket('2001:db8::5')).toBe('2001:db8:0:0::/64');
    expect(ipKey(new Headers({ 'x-forwarded-for': '2001:db8:0:12::9' })).value).toBe(
      '2001:db8:0:12::/64'
    );
  });

  it('words the wait', () => {
    expect(retryAfterText(20)).toBe('in a minute');
    expect(retryAfterText(60)).toBe('in 1 minute');
    expect(retryAfterText(61)).toBe('in 2 minutes');
  });

  it('answers 429 with Retry-After', async () => {
    const res = tooManyRequests({ retryAfterSeconds: 42 }, 'Slow down.');
    expect(res.status).toBe(429);
    expect(res.headers.get('Retry-After')).toBe('42');
    expect(await res.json()).toEqual({ error: 'Slow down.' });
  });
});
