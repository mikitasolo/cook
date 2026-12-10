import { getDb } from '@/db/client';
import { storeUploadedPhoto } from '@/lib/photos/create';
import { MAX_UPLOAD_BYTES } from '@/lib/photos/process';
import { rateLimit, retryAfterText, tooManyRequests, userKey } from '@/lib/rateLimit';
import { getT } from '@/lib/i18n/server';
import { getCurrentUser } from '@/lib/session';

export const runtime = 'nodejs';
export const maxDuration = 30;

/**
 * Uploads one photo, not yet attached to anything: a recipe or cook log save attaches it
 * by id (lib/photos/data.ts). Re-encoded on the way in (lib/photos/process.ts).
 */
export async function POST(request: Request) {
  const t = await getT();
  const NOT_A_PHOTO = t('photo.err.notPhoto');
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: t('photo.err.signIn') }, { status: 401 });

  const limited = await rateLimit('upload', userKey(user.id));
  if (!limited.ok) {
    return tooManyRequests(
      limited,
      t('rate.photos', { when: retryAfterText(limited.retryAfterSeconds, t) })
    );
  }

  const declared = Number(request.headers.get('content-length') ?? 0);
  if (declared > MAX_UPLOAD_BYTES + 64 * 1024) {
    return Response.json({ error: t('photo.err.tooBig') }, { status: 413 });
  }
  let file: FormDataEntryValue | null;
  try {
    file = (await request.formData()).get('file');
  } catch {
    return Response.json({ error: NOT_A_PHOTO }, { status: 400 });
  }
  if (!(file instanceof File)) return Response.json({ error: NOT_A_PHOTO }, { status: 400 });
  if (file.size > MAX_UPLOAD_BYTES)
    return Response.json({ error: t('photo.err.tooBig') }, { status: 413 });

  const stored = await storeUploadedPhoto(
    await getDb(),
    user.id,
    Buffer.from(await file.arrayBuffer())
  );
  if (stored.ok) return Response.json(stored.photo, { status: 201 });
  if (stored.reason === 'signed-out') {
    return Response.json({ error: t('photo.err.signIn') }, { status: 401 });
  }
  if (stored.reason === 'quota') {
    return Response.json({ error: t('photo.err.quota') }, { status: 413 });
  }
  const tooBig = stored.reason === 'too-large';
  return Response.json(
    { error: tooBig ? t('photo.err.tooBig') : NOT_A_PHOTO },
    { status: tooBig ? 413 : 400 }
  );
}
