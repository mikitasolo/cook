import { afterEach, describe, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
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
