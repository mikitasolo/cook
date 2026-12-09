import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { isDeployed } from '@/lib/env';
import { LOCAL_UPLOADS_DIR, PHOTO_KEY } from '@/lib/photos/storage';

/**
 * Local dev and E2E only: serves photos the local storage wrote under
 * .data/uploads. A 404 on any deployment, and for any key that isn't exactly
 * `uploads/<user>/<uuid>.webp` (so nothing outside that folder is reachable).
 */
export async function GET(_request: Request, { params }: { params: Promise<{ key: string[] }> }) {
  if (isDeployed()) return new Response(null, { status: 404 });
  const key = (await params).key.join('/');
  if (!PHOTO_KEY.test(key)) return new Response(null, { status: 404 });
  try {
    const body = await readFile(path.join(LOCAL_UPLOADS_DIR, key));
    return new Response(body, {
      headers: { 'Content-Type': 'image/webp', 'Cache-Control': 'private, max-age=3600' },
    });
  } catch {
    return new Response(null, { status: 404 });
  }
}
