import 'server-only';
import type { PhotoFile } from './data';
import { photoKey, type PhotoStorage } from './storage';

/** A copied file in the store, not yet recorded: `sourceId` is the photo it came from. */
export interface CopiedPhotoFile {
  sourceId: string;
  storageKey: string;
  url: string;
  width: number;
  height: number;
  bytes: number;
}

export class PhotoCopyFailed extends Error {}

/**
 * Copies each photo's file to a new key of `ownerId`'s (`photoKey`), inside
 * the store. All or nothing: when one copy fails, the files already made are
 * freed and `PhotoCopyFailed` is thrown. Recording them is the caller's, in its
 * transaction; if that rolls back, the caller frees these files too.
 */
export async function copyPhotoFiles(
  storage: PhotoStorage,
  sources: PhotoFile[],
  ownerId: string
): Promise<CopiedPhotoFile[]> {
  const copied: CopiedPhotoFile[] = [];
  try {
    for (const source of sources) {
      const storageKey = photoKey(ownerId);
      const { url } = await storage.copy(source.url, storageKey);
      copied.push({
        sourceId: source.id,
        storageKey,
        url,
        width: source.width,
        height: source.height,
        bytes: source.bytes,
      });
    }
  } catch {
    await storage.remove(copied.map((file) => file.url)).catch(() => {});
    throw new PhotoCopyFailed();
  }
  return copied;
}
