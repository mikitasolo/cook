import 'server-only';
import { copyFile, mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { isDeployed } from '@/lib/env';

/**
 * Where photo files live. Vercel Blob when the store is configured: either
 * `BLOB_STORE_ID` (what connecting a store to the Vercel project sets; the SDK
 * then signs in with the deployment's OIDC token) or a `BLOB_READ_WRITE_TOKEN`
 * (older stores, or a developer pointing at a store by hand). Otherwise, locally
 * only, a folder served by /api/local-uploads, so local dev and E2E never write
 * to the real store. A deployment without either fails loudly instead of writing
 * to a disk that disappears.
 */
export interface PhotoStorage {
  put(key: string, body: Buffer, contentType: string): Promise<{ url: string }>;
  /**
   * A new, independent file at `key` with the bytes of the stored file at
   * `fromUrl` (a URL this store answered), copied inside the store: nothing is
   * downloaded or re-encoded. Throws when the source file is gone.
   */
  copy(fromUrl: string, key: string): Promise<{ url: string }>;
  /** Best-effort: a file that won't delete is an orphan, never an error for the person. */
  remove(urls: string[]): Promise<void>;
}

export const LOCAL_UPLOADS_DIR = path.resolve(
  /*turbopackIgnore: true*/ process.env.LOCAL_UPLOADS_DIR || path.join('.data', 'uploads')
);
export const LOCAL_UPLOADS_ROUTE = '/api/local-uploads/';

/** A stored photo's key: `uploads/<userId>/<uuid>.webp`, nothing else. */
export const PHOTO_KEY = /^uploads\/[A-Za-z0-9-]{1,64}\/[a-f0-9-]{36}\.webp$/;

export function photoKey(userId: string): string {
  return `uploads/${userId}/${crypto.randomUUID()}.webp`;
}

const blobStorage: PhotoStorage = {
  async put(key, body, contentType) {
    const { put } = await import('@vercel/blob');
    const blob = await put(key, body, { access: 'public', contentType, addRandomSuffix: false });
    return { url: blob.url };
  },
  async copy(fromUrl, key) {
    const { copy } = await import('@vercel/blob');
    const blob = await copy(fromUrl, key, {
      access: 'public',
      contentType: 'image/webp',
      addRandomSuffix: false,
    });
    return { url: blob.url };
  },
  async remove(urls) {
    if (urls.length === 0) return;
    const { del } = await import('@vercel/blob');
    await del(urls).catch(() => console.error(`Could not delete ${urls.length} photo file(s)`));
  },
};

/** A local photo URL's key, only when it is a well-formed photo key (no path tricks). */
function localKey(url: string): string | null {
  const key = url.startsWith(LOCAL_UPLOADS_ROUTE) ? url.slice(LOCAL_UPLOADS_ROUTE.length) : '';
  return PHOTO_KEY.test(key) ? key : null;
}

const localStorage: PhotoStorage = {
  async put(key, body) {
    const file = path.join(LOCAL_UPLOADS_DIR, key);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, body);
    return { url: `${LOCAL_UPLOADS_ROUTE}${key}` };
  },
  async copy(fromUrl, key) {
    const from = localKey(fromUrl);
    if (!from || !PHOTO_KEY.test(key)) throw new Error('Not a stored photo');
    const file = path.join(LOCAL_UPLOADS_DIR, key);
    await mkdir(path.dirname(file), { recursive: true });
    await copyFile(path.join(LOCAL_UPLOADS_DIR, from), file);
    return { url: `${LOCAL_UPLOADS_ROUTE}${key}` };
  },
  async remove(urls) {
    for (const url of urls) {
      const key = localKey(url);
      if (key) await rm(path.join(LOCAL_UPLOADS_DIR, key), { force: true });
    }
  },
};

function blobConfigured(): boolean {
  return Boolean(process.env.BLOB_STORE_ID?.trim() || process.env.BLOB_READ_WRITE_TOKEN?.trim());
}

export function getPhotoStorage(): PhotoStorage {
  if (blobConfigured()) return blobStorage;
  if (isDeployed()) throw new Error('No Blob store: set BLOB_STORE_ID or BLOB_READ_WRITE_TOKEN');
  return localStorage;
}
