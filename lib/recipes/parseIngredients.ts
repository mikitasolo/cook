import type { IngredientLine } from './types';

/**
 * Turns pasted text into ingredient lines: one per line, bullets and numbering
 * stripped; a line ending in ":" is a section heading. Each line is split into
 * quantity, unit, name and note as well as it can be; every part stays
 * editable, so a wrong guess costs a tap, never data (nothing is dropped).
 */
export function parseIngredientBlock(text: string, makeId: () => string): IngredientLine[] {
  return text
    .split(/\r?\n/)
    .map((raw) => raw.replace(/^\s*(?:[-–—•*·▪◦]|\d+[.)])\s+/, '').trim())
    .filter((line) => line.length > 0)
    .map((line) =>
      /:$/.test(line)
        ? { kind: 'section' as const, id: makeId(), title: line.replace(/:+$/, '').trim() }
        : { kind: 'item' as const, id: makeId(), ...parseIngredientLine(line) }
    );
}

const FRACTIONS = '½⅓⅔¼¾⅕⅖⅗⅘⅙⅚⅛⅜⅝⅞';
// One number, most specific form first: regex alternation takes the first
// alternative that matches, so a bare "1" would otherwise win over "1/2" and
// leave "/2 tsp" for the unit. Covers the forms `parseQuantity` (scale.ts) reads; a quantity it can't read
// ("1-1/2") is still kept as typed, just not scaled.
const NUMBER = String.raw`\d+\s+\d+/\d+|\d+/\d+|\d+(?:[.,]\d+)?\s*[${FRACTIONS}]|\d+(?:[.,]\d+)?|[${FRACTIONS}]`;
// A quantity: "2", "1.5", "1,5", "1/2", "1 1/2", "1½", "½", "2-3", "2–3", "2 to 3", "~200".
const QUANTITY = new RegExp(
  String.raw`^~?\s*(?:${NUMBER})(?:(?:\s*[-–—]\s*|\s+(?:to|до)\s+)(?:${NUMBER}))?(?![\d/])`
);

// Units, longest first so "tbsp" wins over "t". Matched as whole words,
// case-insensitive; a trailing "." is allowed ("ст. л.", "oz.").
const UNITS = [
  'tablespoons',
  'tablespoon',
  'teaspoons',
  'teaspoon',
  'kilograms',
  'kilogram',
  'milliliters',
  'millilitres',
  'milliliter',
  'millilitre',
  'grams',
  'gram',
  'liters',
  'litres',
  'liter',
  'litre',
  'pounds',
  'pound',
  'ounces',
  'ounce',
  'cups',
  'cup',
  'tbsp',
  'tbs',
  'tsp',
  'kg',
  'mg',
  'ml',
  'dl',
  'cl',
  'lb',
  'lbs',
  'oz',
  'g',
  'l',
  'pinches',
  'pinch',
  'dashes',
  'dash',
  'cloves',
  'clove',
  'cans',
  'can',
  'tins',
  'tin',
  'pieces',
  'piece',
  'pcs',
  'pc',
  'slices',
  'slice',
  'bunches',
  'bunch',
  'handfuls',
  'handful',
  'sprigs',
  'sprig',
  'sticks',
  'stick',
  'packs',
  'pack',
  'ст. л.',
  'ст.л.',
  'ч. л.',
  'ч.л.',
  'стакана',
  'стаканов',
  'стакан',
  'щепотка',
  'щепотки',
  'зубчика',
  'зубчиков',
  'зубчик',
  'пучок',
  'пучка',
  'банка',
  'банки',
  'кг',
  'мл',
  'шт',
  'г',
  'л',
];
const UNIT = new RegExp(
  String.raw`^(${UNITS.map((u) => u.replace(/[.]/g, '\\.')).join('|')})\.?(?=\s|$|,)`,
  'iu'
);

export interface ParsedIngredient {
  quantity: string | null;
  unit: string | null;
  name: string;
  note: string | null;
}

export function parseIngredientLine(line: string): ParsedIngredient {
  let rest = line.replace(/\s+/g, ' ').trim();

  let quantity: string | null = null;
  const q = rest.match(QUANTITY);
  if (q) {
    quantity = q[0].replace(/\s+/g, ' ').trim();
    rest = rest.slice(q[0].length).trim();
  }

  let unit: string | null = null;
  if (quantity) {
    const u = rest.match(UNIT);
    if (u) {
      unit = u[1];
      rest = rest.slice(u[0].length).trim();
      if (rest.toLowerCase().startsWith('of ')) rest = rest.slice(3);
    }
  }

  let note: string | null = null;
  const comma = rest.indexOf(',');
  if (comma > 0) {
    note = rest.slice(comma + 1).trim() || null;
    rest = rest.slice(0, comma).trim();
  }
  const paren = rest.match(/^(.*?)\s*\(([^)]*)\)\s*$/);
  if (paren && paren[1]) {
    note = [paren[2].trim(), note].filter(Boolean).join(', ') || null;
    rest = paren[1].trim();
  }

  // Nothing left for a name (e.g. "2 eggs" mis-split can't happen, but "200 g" alone can):
  // keep the line whole rather than lose it.
  if (!rest) return { quantity: null, unit: null, name: line.trim(), note: null };
  return { quantity, unit, name: rest, note };
}

/**
 * Pasted steps: numbered lines ("1.", "2)") or paragraphs separated by blank
 * lines each become a step; a lone line ending in ":" is a section.
 */
export function parseStepBlock(
  text: string,
  makeId: () => string
): ({ kind: 'step'; id: string; text: string } | { kind: 'section'; id: string; title: string })[] {
  const lines = text.split(/\r?\n/);
  const numbered = lines.filter((l) => /^\s*(?:step\s*)?\d+[.):]\s+/i.test(l)).length >= 2;
  const chunks: string[] = [];
  let current: string[] = [];
  const flush = () => {
    if (current.length) chunks.push(current.join('\n').trim());
    current = [];
  };
  for (const raw of lines) {
    const line = raw.trim();
    if (numbered ? /^(?:step\s*)?\d+[.):]\s+/i.test(line) : line === '') flush();
    if (line === '' && numbered) continue;
    if (line) current.push(line.replace(/^(?:step\s*)?\d+[.):]\s+/i, ''));
  }
  flush();
  return chunks
    .filter(Boolean)
    .map((chunk) =>
      /^[^\n]{1,80}:$/.test(chunk)
        ? { kind: 'section' as const, id: makeId(), title: chunk.slice(0, -1).trim() }
        : { kind: 'step' as const, id: makeId(), text: chunk }
    );
}
