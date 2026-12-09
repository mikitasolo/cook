/**
 * What an upload really is, from its first bytes, never from its name or the
 * browser's `type`. Only these four photo formats are accepted; anything else
 * (SVG above all: it would reach librsvg) is refused before sharp reads it.
 */
export type PhotoFormat = 'jpeg' | 'png' | 'webp' | 'avif';

export function sniffPhotoFormat(bytes: Uint8Array): PhotoFormat | null {
  const at = (offset: number, ...values: number[]) =>
    values.every((value, i) => bytes[offset + i] === value);
  const ascii = (offset: number, text: string) =>
    at(offset, ...Array.from(text, (c) => c.charCodeAt(0)));

  if (at(0, 0xff, 0xd8, 0xff)) return 'jpeg';
  if (at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return 'png';
  if (ascii(0, 'RIFF') && ascii(8, 'WEBP')) return 'webp';
  // ISO-BMFF: size, "ftyp", then a major brand.
  if (ascii(4, 'ftyp') && (ascii(8, 'avif') || ascii(8, 'avis'))) return 'avif';
  return null;
}

/** sharp's name for each format's decoder, to confirm the sniff after `metadata()`. */
export const SHARP_FORMAT: Record<PhotoFormat, string> = {
  jpeg: 'jpeg',
  png: 'png',
  webp: 'webp',
  avif: 'heif',
};
