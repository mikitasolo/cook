import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

// Reads the colour tokens straight from app/globals.css, so changing a value
// re-checks it: every text-on-background pair the kit uses must meet WCAG AA
// (4.5:1 for text, 3:1 for large text and UI boundaries) in both themes.

const css = readFileSync(path.join(process.cwd(), 'app/globals.css'), 'utf8');

function tokens(selector: string): Record<string, string> {
  const start = css.indexOf(`${selector} {`);
  const block = css.slice(start, css.indexOf('}', start));
  return Object.fromEntries(
    [...block.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6});/gi)].map(([, name, hex]) => [name, hex])
  );
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const TEXT_PAIRS: [string, string][] = [
  ['ink', 'paper'],
  ['ink', 'surface'],
  ['ink', 'surface-2'],
  ['muted', 'paper'],
  ['muted', 'surface'],
  ['muted', 'surface-2'],
  ['accent', 'paper'],
  ['accent', 'surface'],
  ['accent', 'accent-soft'],
  ['accent-ink', 'accent'],
  ['accent-ink', 'accent-hover'],
  ['success', 'surface'],
  ['success', 'success-soft'],
  ['danger', 'surface'],
  ['danger', 'danger-soft'],
  ['accent-ink', 'danger'],
  ...[1, 2, 3, 4, 5, 6].flatMap((n): [string, string][] => [
    ['ink', `cover-${n}`],
    ['muted', `cover-${n}`],
  ]),
];

describe.each([
  ['light', ':root'],
  ['dark', "[data-theme='dark']"],
])('%s theme', (_name, selector) => {
  const t = tokens(selector);

  it.each(TEXT_PAIRS)('%s on %s reads at 4.5:1 or better', (fg, bg) => {
    expect(t[fg], fg).toBeDefined();
    expect(t[bg], bg).toBeDefined();
    expect(contrast(t[fg], t[bg])).toBeGreaterThanOrEqual(4.5);
  });

  it('the focus ring stands out at 3:1 on every ground', () => {
    for (const ground of ['paper', 'surface', 'surface-2']) {
      expect(contrast(t.ring, t[ground]), ground).toBeGreaterThanOrEqual(3);
    }
  });
});
