import { afterEach, describe, expect, it, vi } from 'vitest';

const headerValues = vi.hoisted(() => new Map<string, string>());
vi.mock('next/headers', () => ({
  headers: async () => ({ get: (k: string) => headerValues.get(k) ?? null }),
}));
const blob = vi.hoisted(() => ({ put: vi.fn(), del: vi.fn() }));
vi.mock('@vercel/blob', () => blob);

afterEach(() => {
  headerValues.clear();
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe('requestOrigin', () => {
  it('uses the proxy’s forwarded host and scheme, else the host header', async () => {
    const { requestOrigin } = await import('@/lib/requestOrigin');
    headerValues.set('x-forwarded-host', 'cook.example, internal');
    headerValues.set('x-forwarded-proto', 'https, http');
    headerValues.set('host', 'ignored');
    expect(await requestOrigin()).toBe('https://cook.example');

    headerValues.clear();
    headerValues.set('host', 'localhost:4031');
    expect(await requestOrigin()).toBe('http://localhost:4031');

    headerValues.clear();
    expect(await requestOrigin()).toBeUndefined();
  });
});

describe('Vercel Blob storage', () => {
  it('is used whenever a token is set: public, at the exact key, deleted by URL', async () => {
    vi.stubEnv('BLOB_READ_WRITE_TOKEN', 'vercel_blob_rw_store_secret');
    blob.put.mockResolvedValue({
      url: 'https://store.public.blob.vercel-storage.com/uploads/u/x.webp',
    });
    const { getPhotoStorage } = await import('@/lib/photos/storage');
    const storage = getPhotoStorage();

    expect(await storage.put('uploads/u/x.webp', Buffer.from('b'), 'image/webp')).toEqual({
      url: 'https://store.public.blob.vercel-storage.com/uploads/u/x.webp',
    });
    expect(blob.put).toHaveBeenCalledWith('uploads/u/x.webp', Buffer.from('b'), {
      access: 'public',
      contentType: 'image/webp',
      addRandomSuffix: false,
    });

    await storage.remove([]);
    expect(blob.del).not.toHaveBeenCalled();
    blob.del.mockRejectedValueOnce(new Error('store down'));
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    await expect(storage.remove(['https://x/1'])).resolves.toBeUndefined(); // best-effort
    expect(logged).toHaveBeenCalledWith('Could not delete 1 photo file(s)');
  });

  it('is used when only a store ID is set, as a store connected to the Vercel project does', async () => {
    vi.stubEnv('BLOB_READ_WRITE_TOKEN', '');
    vi.stubEnv('BLOB_STORE_ID', 'store_abc');
    vi.stubEnv('VERCEL_ENV', 'preview');
    blob.put.mockResolvedValue({
      url: 'https://store.public.blob.vercel-storage.com/uploads/u/y.webp',
    });
    const { getPhotoStorage } = await import('@/lib/photos/storage');
    expect(await getPhotoStorage().put('uploads/u/y.webp', Buffer.from('b'), 'image/webp')).toEqual(
      {
        url: 'https://store.public.blob.vercel-storage.com/uploads/u/y.webp',
      }
    );
  });
});
