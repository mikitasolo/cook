import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { __setLimiters, emailKey, ipKey, storedKey } from '@/lib/rateLimit';

const signIn = vi.hoisted(() => vi.fn());
vi.mock('@/lib/auth', () => ({ signIn }));
const requestHeaders = vi.hoisted(() => ({ value: new Headers() }));
vi.mock('next/headers', () => ({ headers: async () => requestHeaders.value }));
const verifyTurnstileToken = vi.hoisted(() => vi.fn());
vi.mock('@/lib/turnstile', () => ({ verifyTurnstileToken }));

const { requestSignInLink } = await import('@/app/(auth)/sign-in/actions');

afterEach(() => __setLimiters(null));

function form(fields: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

describe('requestSignInLink', () => {
  beforeEach(() => {
    signIn.mockReset();
    verifyTurnstileToken.mockReset().mockResolvedValue('skipped');
    requestHeaders.value = new Headers({ 'x-forwarded-for': '203.0.113.7' });
  });

  it('refuses something that is not an email, without sending', async () => {
    const state = await requestSignInLink({ status: 'idle' }, form({ email: 'grandma' }));
    expect(state.status).toBe('invalid');
    expect(signIn).not.toHaveBeenCalled();
  });

  it('sends a link to the normalised address and keeps a safe next path', async () => {
    signIn.mockResolvedValue('/sign-in');
    const state = await requestSignInLink(
      { status: 'idle' },
      form({ email: '  Ann@Example.COM ', next: 'https://evil.example' })
    );
    expect(state).toEqual({ status: 'sent', email: 'ann@example.com' });
    expect(signIn).toHaveBeenCalledWith('nodemailer', {
      email: 'ann@example.com',
      redirectTo: '/',
      redirect: false,
    });
  });

  it('says so when the email could not be sent, and logs no address', async () => {
    signIn.mockRejectedValue(new Error('SMTP down for ann@example.com'));
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const state = await requestSignInLink({ status: 'idle' }, form({ email: 'ann@example.com' }));
    expect(state.status).toBe('failed');
    expect(JSON.stringify(log.mock.calls)).not.toContain('ann@example.com');
  });

  it('checks the Turnstile token with the visitor’s IP, and sends nothing when it fails', async () => {
    verifyTurnstileToken.mockResolvedValue('failed');
    const state = await requestSignInLink(
      { status: 'idle' },
      form({ email: 'ann@example.com', 'cf-turnstile-response': 'tok' })
    );
    expect(verifyTurnstileToken).toHaveBeenCalledWith('tok', '203.0.113.7', 'sign-in');
    expect(state).toMatchObject({ status: 'failed', message: expect.stringMatching(/not a bot/) });
    expect(signIn).not.toHaveBeenCalled();
  });

  it('goes ahead when Cloudflare gives no verdict', async () => {
    verifyTurnstileToken.mockResolvedValue('unavailable');
    signIn.mockResolvedValue('/sign-in');
    const state = await requestSignInLink({ status: 'idle' }, form({ email: 'ann@example.com' }));
    expect(verifyTurnstileToken).toHaveBeenCalledWith(null, '203.0.113.7', 'sign-in');
    expect(state.status).toBe('sent');
  });

  it('limits links per address and per IP; an IP over its limit spends no address budget', async () => {
    const seen: string[] = [];
    const limiter = (allow: boolean) => ({
      limit: vi.fn(async (key: string) => {
        seen.push(key);
        return { success: allow, reset: Date.now() + 5 * 60_000 };
      }),
    });
    __setLimiters({ signInIp: limiter(false), signInEmail: limiter(true) });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const blocked = await requestSignInLink({ status: 'idle' }, form({ email: 'ann@example.com' }));
    expect(blocked).toEqual({
      status: 'failed',
      message: 'Too many sign-in links asked for. Try again in 5 minutes.',
    });
    expect(seen).toEqual([storedKey(ipKey(requestHeaders.value))]);

    __setLimiters({ signInIp: limiter(true), signInEmail: limiter(false) });
    expect(
      (await requestSignInLink({ status: 'idle' }, form({ email: 'Ann@example.com' }))).status
    ).toBe('failed');
    expect(seen.at(-1)).toBe(storedKey(emailKey('ann@example.com')));
    expect(signIn).not.toHaveBeenCalled();
  });
});
