import { mkdtemp, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

async function local() {
  const dir = await mkdtemp(path.join(tmpdir(), 'cook-uploads-'));
  vi.stubEnv('LOCAL_UPLOADS_DIR', dir);
  vi.stubEnv('BLOB_READ_WRITE_TOKEN', '');
  vi.stubEnv('BLOB_STORE_ID', '');
  vi.stubEnv('VERCEL_ENV', '');
  const storage = await import('@/lib/photos/storage');
  const route = await import('@/app/api/local-uploads/[...key]/route');
  return { dir, storage, route };
}

const get = (route: { GET: Function }, key: string) =>
  route.GET(new Request('http://test'), {
    params: Promise.resolve({ key: key.split('/') }),
  }) as Promise<Response>;

describe('local photo storage', () => {
  it('writes under the local folder, serves it back, and removes it', async () => {
    const { dir, storage, route } = await local();
    const key = storage.photoKey('user-1');
    expect(key).toMatch(storage.PHOTO_KEY);
    const { url } = await storage
      .getPhotoStorage()
      .put(key, Buffer.from('webp-bytes'), 'image/webp');
    expect(url).toBe(`/api/local-uploads/${key}`);

    const res = await get(route, key);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('image/webp');
    expect(await res.text()).toBe('webp-bytes');

    await storage
      .getPhotoStorage()
      .remove([url, '/api/local-uploads/../../etc/passwd', 'https://elsewhere/x']);
    expect(await readdir(path.join(dir, 'uploads', 'user-1'))).toEqual([]);
    expect((await get(route, key)).status).toBe(404);
  });

  it('serves nothing outside uploads/<user>/<uuid>.webp', async () => {
    const { route } = await local();
    for (const key of [
      '../.env',
      'uploads/u/../../secret.webp',
      'uploads/u/x.png',
      'db/pglite/base',
    ]) {
      expect((await get(route, key)).status).toBe(404);
    }
  });

  it('is never used on a deployment: no Blob store there is an error, the route is a 404', async () => {
    vi.stubEnv('BLOB_READ_WRITE_TOKEN', '');
    vi.stubEnv('BLOB_STORE_ID', '');
    vi.stubEnv('VERCEL_ENV', 'production');
    const storage = await import('@/lib/photos/storage');
    expect(() => storage.getPhotoStorage()).toThrow('BLOB_STORE_ID or BLOB_READ_WRITE_TOKEN');
    const route = await import('@/app/api/local-uploads/[...key]/route');
    expect((await get(route, storage.photoKey('u'))).status).toBe(404);
  });
});
