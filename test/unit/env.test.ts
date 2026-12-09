import { afterEach, describe, expect, it, vi } from 'vitest';
import { authSecret, emailOutboxDir, emailTransport } from '@/lib/env';

afterEach(() => vi.unstubAllEnvs());

describe('emailTransport', () => {
  it('defaults to console locally and smtp when deployed', () => {
    vi.stubEnv('EMAIL_TRANSPORT', '');
    vi.stubEnv('VERCEL_ENV', '');
    expect(emailTransport()).toBe('console');
    vi.stubEnv('VERCEL_ENV', 'preview');
    expect(emailTransport()).toBe('smtp');
  });

  it('refuses console on a deployment: a printed magic link is a credential', () => {
    vi.stubEnv('EMAIL_TRANSPORT', 'console');
    vi.stubEnv('VERCEL_ENV', 'production');
    expect(() => emailTransport()).toThrow('only allowed locally');
  });

  it('refuses an unknown transport', () => {
    vi.stubEnv('EMAIL_TRANSPORT', 'carrier-pigeon');
    expect(() => emailTransport()).toThrow();
  });
});

describe('authSecret', () => {
  it('has a local fallback but requires a real secret when deployed', () => {
    vi.stubEnv('AUTH_SECRET', '');
    vi.stubEnv('VERCEL_ENV', '');
    expect(authSecret()).toBeTruthy();
    vi.stubEnv('VERCEL_ENV', 'production');
    expect(() => authSecret()).toThrow('AUTH_SECRET');
  });
});

describe('emailOutboxDir', () => {
  it('is never used on a deployment', () => {
    vi.stubEnv('EMAIL_OUTBOX_DIR', '/tmp/outbox');
    vi.stubEnv('VERCEL_ENV', 'preview');
    expect(emailOutboxDir()).toBeNull();
  });
});

describe('smtpConfig and emailFrom', () => {
  it('reads the SMTP server, secure by default only on 465', async () => {
    const { smtpConfig } = await import('@/lib/env');
    vi.stubEnv('SMTP_HOST', 'smtp.example');
    vi.stubEnv('SMTP_USER', 'u');
    vi.stubEnv('SMTP_PASSWORD', 'p');
    vi.stubEnv('SMTP_PORT', '465');
    vi.stubEnv('SMTP_SECURE', '');
    expect(smtpConfig()).toEqual({
      host: 'smtp.example',
      port: 465,
      secure: true,
      user: 'u',
      password: 'p',
    });
    vi.stubEnv('SMTP_PORT', '587');
    expect(smtpConfig().secure).toBe(false);
    vi.stubEnv('SMTP_PORT', 'abc');
    expect(() => smtpConfig()).toThrow('SMTP_PORT');
    vi.stubEnv('SMTP_PORT', '587');
    vi.stubEnv('SMTP_HOST', '');
    expect(() => smtpConfig()).toThrow('SMTP_HOST is not set');
  });

  it('requires a sender when deployed, with a local stand-in', async () => {
    const { emailFrom } = await import('@/lib/env');
    vi.stubEnv('EMAIL_FROM', '');
    vi.stubEnv('VERCEL_ENV', '');
    expect(emailFrom()).toContain('@');
    vi.stubEnv('VERCEL_ENV', 'production');
    expect(() => emailFrom()).toThrow('EMAIL_FROM');
  });
});
