import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { sniffPhotoFormat } from '@/lib/photos/format';
import { MAX_EDGE, PhotoRejected, processPhoto } from '@/lib/photos/process';

const enc = (text: string) => new TextEncoder().encode(text);

async function jpegWithExif(width: number, height: number) {
  return sharp({ create: { width, height, channels: 3, background: '#b5532a' } })
    .jpeg()
    .withMetadata({
      orientation: 6, // "rotate 90° clockwise to display"
      exif: { IFD0: { Make: 'GrandmaPhone', Copyright: 'secret' }, IFD3: { GPSLatitudeRef: 'N' } },
    })
    .toBuffer();
}

describe('sniffPhotoFormat', () => {
  it('knows the four photo formats by their bytes', async () => {
    const base = sharp({ create: { width: 4, height: 4, channels: 3, background: '#fff' } });
    expect(sniffPhotoFormat(await base.clone().jpeg().toBuffer())).toBe('jpeg');
    expect(sniffPhotoFormat(await base.clone().png().toBuffer())).toBe('png');
    expect(sniffPhotoFormat(await base.clone().webp().toBuffer())).toBe('webp');
    expect(sniffPhotoFormat(await base.clone().avif().toBuffer())).toBe('avif');
  });

  it.each([
    ['SVG', '<svg xmlns="http://www.w3.org/2000/svg"></svg>'],
    ['GIF', 'GIF89a....'],
    ['text', 'hello'],
    ['RIFF that is not WebP', 'RIFF\u0000\u0000\u0000\u0000WAVE'],
  ])('refuses %s', (_name, text) => {
    expect(sniffPhotoFormat(enc(text))).toBeNull();
  });
});

describe('processPhoto', () => {
  it('turns the photo upright, caps its size, re-encodes to WebP and drops all metadata', async () => {
    const out = await processPhoto(await jpegWithExif(3000, 1500));
    // Orientation 6 means the stored 3000×1500 displays as 1500×3000; capped at 2000.
    expect([out.width, out.height]).toEqual([1000, MAX_EDGE]);
    const meta = await sharp(out.body).metadata();
    expect(meta.format).toBe('webp');
    expect(meta.exif).toBeUndefined();
    expect(meta.orientation).toBeUndefined();
    expect(out.body.includes(Buffer.from('GrandmaPhone'))).toBe(false);
  });

  it('never enlarges a small photo', async () => {
    const small = await sharp({
      create: { width: 320, height: 200, channels: 3, background: '#000' },
    })
      .png()
      .toBuffer();
    expect(await processPhoto(small)).toMatchObject({ width: 320, height: 200 });
  });

  it.each([
    ['empty', Buffer.alloc(0), 'empty'],
    [
      'an SVG',
      Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>'),
      'not-a-photo',
    ],
    ['over 10 MB', Buffer.alloc(10 * 1024 * 1024 + 1, 0xff), 'too-large'],
    ['a JPEG header on garbage', Buffer.from([0xff, 0xd8, 0xff, 0x00, 1, 2, 3, 4]), 'unreadable'],
  ])('refuses %s', async (_name, input, reason) => {
    await expect(processPhoto(input)).rejects.toThrow(new PhotoRejected(reason));
  });

  it('refuses a file whose bytes claim one format but decode as another', async () => {
    const png = await sharp({ create: { width: 4, height: 4, channels: 3, background: '#fff' } })
      .png()
      .toBuffer();
    // A WebP signature glued onto a PNG: the sniff says webp, the decoder disagrees.
    const disguised = Buffer.concat([Buffer.from('RIFF\u0000\u0000\u0000\u0000WEBP'), png]);
    await expect(processPhoto(disguised)).rejects.toBeInstanceOf(PhotoRejected);
  });

  it('keeps the SVG loader blocked for the whole process once loaded', async () => {
    await processPhoto(await jpegWithExif(10, 10)); // loads sharp with the block in place
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"/>');
    await expect(sharp(svg).png().toBuffer()).rejects.toThrow();
  });
});
