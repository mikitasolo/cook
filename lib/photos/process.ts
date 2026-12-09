import 'server-only';
import { SHARP_FORMAT, sniffPhotoFormat } from './format';

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
export const MAX_EDGE = 2000;
const MAX_INPUT_PIXELS = 50_000_000; // ~ a 50 MP photo; beyond is a decompression bomb, not a dish

export class PhotoRejected extends Error {}

export interface ProcessedPhoto {
  body: Buffer;
  width: number;
  height: number;
}

let sharpModule: typeof import('sharp') | undefined;

/**
 * sharp, loaded lazily (only this path pays for it) with every libvips loader
 * blocked except the four photo formats, process-wide: whatever slips past the
 * sniff can't reach the SVG, PDF, TIFF or other parsers.
 */
async function loadSharp() {
  if (!sharpModule) {
    const sharp = (await import('sharp')).default;
    sharp.block({ operation: ['VipsForeignLoad'] });
    sharp.unblock({
      operation: [
        'VipsForeignLoadJpegBuffer',
        'VipsForeignLoadPngBuffer',
        'VipsForeignLoadWebpBuffer',
        'VipsForeignLoadHeifBuffer',
      ],
    });
    sharpModule = sharp as unknown as typeof import('sharp');
  }
  return sharpModule as unknown as typeof import('sharp').default;
}

/**
 * Turns an upload into the photo we store: one of four formats by its bytes,
 * decoded only by that format's loader, turned upright (EXIF orientation baked
 * in), at most 2000 px on its long edge, re-encoded as WebP with every bit of
 * metadata dropped (EXIF, GPS, camera, ICC beyond sRGB).
 */
export async function processPhoto(input: Buffer): Promise<ProcessedPhoto> {
  if (input.byteLength === 0) throw new PhotoRejected('empty');
  if (input.byteLength > MAX_UPLOAD_BYTES) throw new PhotoRejected('too-large');
  const format = sniffPhotoFormat(input);
  if (!format) throw new PhotoRejected('not-a-photo');

  const sharp = await loadSharp();
  const image = sharp(input, { failOn: 'error', limitInputPixels: MAX_INPUT_PIXELS });
  let meta;
  try {
    meta = await image.metadata();
  } catch {
    throw new PhotoRejected('unreadable');
  }
  if (meta.format !== SHARP_FORMAT[format]) throw new PhotoRejected('not-a-photo');

  try {
    const { data, info } = await image
      .rotate()
      .resize({ width: MAX_EDGE, height: MAX_EDGE, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 82 })
      .toBuffer({ resolveWithObject: true });
    return { body: data, width: info.width, height: info.height };
  } catch {
    throw new PhotoRejected('unreadable');
  }
}
