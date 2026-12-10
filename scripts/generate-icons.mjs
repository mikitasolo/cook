// Renders the PWA icons from the logo in app/icon.svg. Run `node scripts/generate-icons.mjs`
// after changing the logo and commit the PNGs: they are static files, not built.
import { readFileSync } from 'node:fs';
import sharp from 'sharp';

const svg = readFileSync('app/icon.svg', 'utf8');
// The logo is a rounded square. "Any" icons keep that shape; the maskable and
// apple-touch ones are full-bleed (the OS rounds them) and, for maskable, the
// bowl is shrunk into the central safe zone so no mask clips it.
const mark = svg
  .replace(/<rect[^>]*\/>/, '')
  .replace(/^<svg[^>]*>/, '')
  .replace('</svg>', '');
const BG = '#a84a22';
const fullBleed = (scale) => {
  const offset = (32 - 32 * scale) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" fill="${BG}"/><g transform="translate(${offset} ${offset}) scale(${scale})">${mark}</g></svg>`;
};

const jobs = [
  ['public/icons/icon-192.png', svg, 192],
  ['public/icons/icon-512.png', svg, 512],
  ['public/icons/maskable-512.png', fullBleed(0.7), 512],
  ['app/apple-icon.png', fullBleed(0.9), 180],
];
for (const [file, source, size] of jobs) {
  await sharp(Buffer.from(source), { density: 384 }).resize(size, size).png().toFile(file);
}
