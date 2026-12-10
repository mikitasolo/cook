import { getDb } from '@/db/client';
import { authorizeCron } from '@/lib/cronAuth';
import { sweepUnattachedPhotos } from '@/lib/photos/data';
import { getPhotoStorage } from '@/lib/photos/storage';

export const dynamic = 'force-dynamic';

/**
 * Daily (vercel.json): deletes photo uploads no recipe or cook log save took, a week after
 * upload, then frees exactly the files of the rows it deleted. Off (404) when
 * `CRON_SECRET` is unset; 401 without the right bearer token. Logs counts only.
 */
export async function GET(request: Request) {
  const auth = authorizeCron(request);
  if (auth === 'off') return new Response(null, { status: 404 });
  if (auth === 'denied') return new Response(null, { status: 401 });

  // Storage first: a deployment without a store throws here, before any row goes.
  const storage = getPhotoStorage();
  const urls = await sweepUnattachedPhotos(await getDb());
  if (urls.length > 0) await storage.remove(urls);
  console.info(`photo_sweep deleted=${urls.length}`);
  return Response.json({ deleted: urls.length });
}
