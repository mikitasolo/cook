import { describe, expect, it } from 'vitest';
import { sentryBrowserEnv } from '@/lib/sentry/browserEnv';
import { sentryOptions } from '@/lib/sentry/config';

const DSN = 'https://public@o1.ingest.sentry.io/1';

describe('sentryBrowserEnv', () => {
  // regression: the browser read NEXT_PUBLIC_SENTRY_DSN, a second variable; a
  // deployment with only SENTRY_DSN built a browser bundle that never reported.
  it('hands the server DSN to the browser, so SENTRY_DSN alone turns it on', () => {
    const env = sentryBrowserEnv({ SENTRY_DSN: DSN, VERCEL_ENV: 'preview' });
    expect(env).toEqual({ NEXT_PUBLIC_SENTRY_DSN: DSN, NEXT_PUBLIC_SENTRY_ENVIRONMENT: 'preview' });
    expect(
      sentryOptions({
        dsn: env.NEXT_PUBLIC_SENTRY_DSN,
        vercelEnv: env.NEXT_PUBLIC_SENTRY_ENVIRONMENT,
      })
    ).toMatchObject({ dsn: DSN, environment: 'preview' });
  });

  it('leaves the browser off without a DSN, and outside Vercel even with one', () => {
    for (const input of [{ VERCEL_ENV: 'production' }, { SENTRY_DSN: DSN }]) {
      const env = sentryBrowserEnv(input);
      expect(
        sentryOptions({
          dsn: env.NEXT_PUBLIC_SENTRY_DSN,
          vercelEnv: env.NEXT_PUBLIC_SENTRY_ENVIRONMENT,
        })
      ).toBeNull();
    }
  });

  it('trims stray whitespace from pasted values', () => {
    expect(sentryBrowserEnv({ SENTRY_DSN: ` ${DSN}\n`, VERCEL_ENV: ' production ' })).toEqual({
      NEXT_PUBLIC_SENTRY_DSN: DSN,
      NEXT_PUBLIC_SENTRY_ENVIRONMENT: 'production',
    });
  });
});
