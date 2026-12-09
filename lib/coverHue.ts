/** The cover classes, one per cloth colour in app/globals.css (literal, so Tailwind sees them). */
export const COVER_CLASSES = [
  'bg-cover-1',
  'bg-cover-2',
  'bg-cover-3',
  'bg-cover-4',
  'bg-cover-5',
  'bg-cover-6',
] as const;

/** A cookbook's cover colour, from its id: stable across renames, spread across the six. */
export function coverClass(id: string): (typeof COVER_CLASSES)[number] {
  let hash = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) {
    hash ^= id.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return COVER_CLASSES[(hash >>> 0) % COVER_CLASSES.length];
}
