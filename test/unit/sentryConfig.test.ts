import type { ErrorEvent } from '@sentry/nextjs';
import { describe, expect, it } from 'vitest';
import {
  DATA_COLLECTION,
  sentryEnvironment,
  sentryOptions,
  withoutSessions,
} from '@/lib/sentry/config';

const DSN = 'https://public@o1.ingest.sentry.io/1';

describe('sentryEnvironment', () => {
  it('is on for Vercel Preview and Production only', () => {
    expect(sentryEnvironment('production')).toBe('production');
    expect(sentryEnvironment('preview')).toBe('preview');
    expect(sentryEnvironment('development')).toBeNull();
    expect(sentryEnvironment('')).toBeNull();
    expect(sentryEnvironment(undefined)).toBeNull();
  });
});

describe('sentryOptions', () => {
  it('is off without a DSN, and off outside a deployment even with one', () => {
    expect(sentryOptions({ dsn: undefined, vercelEnv: 'production' })).toBeNull();
    expect(sentryOptions({ dsn: '  ', vercelEnv: 'production' })).toBeNull();
    expect(sentryOptions({ dsn: DSN, vercelEnv: undefined })).toBeNull();
    expect(sentryOptions({ dsn: DSN, vercelEnv: 'development' })).toBeNull();
  });

  it('collects nothing personal and sets no tracing or replay', () => {
    const options = sentryOptions({ dsn: DSN, vercelEnv: 'preview' });
    expect(options).toMatchObject({ dsn: DSN, environment: 'preview' });
    expect(options?.dataCollection).toBe(DATA_COLLECTION);
    expect(DATA_COLLECTION).toMatchObject({
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
      stackFrameVariables: false,
    });
    expect(options).not.toHaveProperty('tracesSampleRate');
    expect(options).not.toHaveProperty('replaysSessionSampleRate');
    expect(options).not.toHaveProperty('integrations');
  });

  it('runs every event through the scrubber', async () => {
    const options = sentryOptions({ dsn: DSN, vercelEnv: 'production' })!;
    const sent = await options.beforeSend!(
      {
        type: undefined,
        message: 'for a@b.io',
        user: { id: 'u1', email: 'a@b.io' },
      } as ErrorEvent,
      {}
    );
    expect(JSON.stringify(sent)).not.toContain('a@b.io');
    expect(sent?.user).toEqual({ id: 'u1' });
    expect(options.beforeBreadcrumb!({ message: '/join#tok' })).toEqual({ message: '/join' });
  });
});

describe('withoutSessions', () => {
  it('drops the browser’s release-health sessions and keeps the rest', () => {
    const names = withoutSessions([
      { name: 'GlobalHandlers' },
      { name: 'BrowserSession' },
      { name: 'Dedupe' },
    ]).map((i) => i.name);
    expect(names).toEqual(['GlobalHandlers', 'Dedupe']);
  });
});
