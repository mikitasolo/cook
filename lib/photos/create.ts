import 'server-only';
import type { Db } from '@/db/client';
import { isForeignKeyViolation } from '@/lib/dbErrors';
import { addUploadedPhoto, USER_PHOTO_QUOTA_BYTES, usedPhotoBytes, type PhotoView } from './data';
import { PhotoRejected, processPhoto } from './process';
import { getPhotoStorage, photoKey } from './storage';

export type StorePhotoResult =
  | { ok: true; photo: PhotoView }
  | { ok: false; reason: 'not-a-photo' | 'too-large' | 'quota' | 'signed-out' };

/**
 * Turns raw bytes (a file someone picked, or a recipe page's photo fetched by
 * the import) into the owner's own **unattached** upload: re-encoded by
 * `processPhoto`, checked against the owner's photo quota, stored, recorded. A
 * recipe or cook log save attaches it by id; one nobody saves is swept.
 *
 * Rate limiting is the caller's: each path counts against the `upload` limit
 * before it gets here.
 */
export async function storeUploadedPhoto(
  db: Db,
  ownerId: string,
  input: Buffer
): Promise<StorePhotoResult> {
  let processed;
  try {
    processed = await processPhoto(input);
  } catch (error) {
    if (error instanceof PhotoRejected) {
      return { ok: false, reason: error.message === 'too-large' ? 'too-large' : 'not-a-photo' };
    }
    throw error;
  }

  const bytes = processed.body.byteLength;
  if ((await usedPhotoBytes(db, ownerId)) + bytes > USER_PHOTO_QUOTA_BYTES) {
    return { ok: false, reason: 'quota' };
  }

  const key = photoKey(ownerId);
  const storage = getPhotoStorage();
  const { url } = await storage.put(key, processed.body, 'image/webp');
  try {
    const photo = await addUploadedPhoto(db, {
      ownerId,
      storageKey: key,
      url,
      width: processed.width,
      height: processed.height,
      bytes,
    });
    return { ok: true, photo };
  } catch (error) {
    // No row points at the file: free it rather than leave it for nobody. A
    // foreign-key failure means the account was deleted meanwhile (COOK-22).
    await storage.remove([url]).catch(() => {});
    if (isForeignKeyViolation(error)) return { ok: false, reason: 'signed-out' };
    throw error;
  }
}
