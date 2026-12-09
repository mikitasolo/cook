import { getDb } from '@/db/client';
import { releaseUnattachedPhoto } from '@/lib/photos/data';
import { getPhotoStorage } from '@/lib/photos/storage';
import { getCurrentUser } from '@/lib/session';

/**
 * Hands back an upload that no save took (removed or the form left before
 * saving). Only the caller's own, only while unattached; the answer is the
 * same either way, so it reveals nothing about other people's photos.
 */
export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return new Response(null, { status: 401 });
  const { id } = await params;
  const url = await releaseUnattachedPhoto(await getDb(), id, user.id);
  if (url) await getPhotoStorage().remove([url]);
  return new Response(null, { status: 204 });
}
