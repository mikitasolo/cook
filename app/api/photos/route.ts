import { getDb } from '@/db/client';
import { addUploadedPhoto, USER_PHOTO_QUOTA_BYTES, usedPhotoBytes } from '@/lib/photos/data';
import { MAX_UPLOAD_BYTES, PhotoRejected, processPhoto } from '@/lib/photos/process';
import { getPhotoStorage, photoKey } from '@/lib/photos/storage';
import { rateLimit, retryAfterText, tooManyRequests, userKey } from '@/lib/rateLimit';
import { getCurrentUser } from '@/lib/session';

export const runtime = 'nodejs';
export const maxDuration = 30;

const NOT_A_PHOTO = 'That file isn’t a photo we can use. Try a JPEG, PNG, WebP or AVIF.';

/**
 * Uploads one photo, not yet attached to anything: a recipe or cook log save attaches it
 * by id (lib/photos/data.ts). Re-encoded on the way in (lib/photos/process.ts).
 */
export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: 'Sign in to upload photos.' }, { status: 401 });

  const limited = await rateLimit('upload', userKey(user.id));
  if (!limited.ok) {
    return tooManyRequests(
      limited,
      `That’s a lot of photos at once. Try again ${retryAfterText(limited.retryAfterSeconds)}.`
    );
  }

  const declared = Number(request.headers.get('content-length') ?? 0);
  if (declared > MAX_UPLOAD_BYTES + 64 * 1024) {
    return Response.json({ error: 'Photos can be up to 10 MB.' }, { status: 413 });
  }
  let file: FormDataEntryValue | null;
  try {
    file = (await request.formData()).get('file');
  } catch {
    return Response.json({ error: NOT_A_PHOTO }, { status: 400 });
  }
  if (!(file instanceof File)) return Response.json({ error: NOT_A_PHOTO }, { status: 400 });
  if (file.size > MAX_UPLOAD_BYTES)
    return Response.json({ error: 'Photos can be up to 10 MB.' }, { status: 413 });

  let processed;
  try {
    processed = await processPhoto(Buffer.from(await file.arrayBuffer()));
  } catch (error) {
    if (error instanceof PhotoRejected) {
      const tooBig = error.message === 'too-large';
      return Response.json(
        { error: tooBig ? 'Photos can be up to 10 MB.' : NOT_A_PHOTO },
        { status: tooBig ? 413 : 400 }
      );
    }
    throw error;
  }

  const db = await getDb();
  if ((await usedPhotoBytes(db, user.id)) + processed.body.byteLength > USER_PHOTO_QUOTA_BYTES) {
    return Response.json(
      { error: 'You’ve used all your photo space. Remove some photos first.' },
      { status: 413 }
    );
  }

  const key = photoKey(user.id);
  const { url } = await getPhotoStorage().put(key, processed.body, 'image/webp');
  const photo = await addUploadedPhoto(db, {
    ownerId: user.id,
    storageKey: key,
    url,
    width: processed.width,
    height: processed.height,
    bytes: processed.body.byteLength,
  });
  return Response.json(photo, { status: 201 });
}
