import { afterEach, describe, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
  delete (globalThis as { __cookDb?: unknown }).__cookDb;
});

describe('getDb', () => {
  it('refuses to fall back to a local database on a deployment', async () => {
    vi.stubEnv('DATABASE_URL', '');
    vi.stubEnv('VERCEL_ENV', 'preview');
    const { getDb } = await import('@/db/client');
    await expect(getDb()).rejects.toThrow('DATABASE_URL is not set');
  });

  it('retries after a failed connection instead of caching the failure', async () => {
    vi.stubEnv('DATABASE_URL', '');
    vi.stubEnv('VERCEL_ENV', 'production');
    const { getDb } = await import('@/db/client');
    const first = getDb();
    await expect(first).rejects.toThrow();
    expect(getDb()).not.toBe(first);
    await expect(getDb()).rejects.toThrow();
  });
});

// regression: a module-level cache gave route handlers and pages (separate
// bundles) separate PGlite instances on one folder, so a session written by the
// sign-in callback was invisible to the page it redirected to.
describe('getDb across module instances', () => {
  it('answers the connection another copy of the module opened', async () => {
    const shared = new Promise(() => {}) as never;
    (globalThis as { __cookDb?: unknown }).__cookDb = shared;
    const { getDb } = await import('@/db/client');
    expect(getDb()).toBe(shared);
  });
});
