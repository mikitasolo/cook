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
const QUANTITY_SRC = String.raw`~?\s*(?:${NUMBER})(?:(?:\s*[-–—]\s*|\s+(?:to|до)\s+)(?:${NUMBER}))?(?![\d/])`;
const QUANTITY = new RegExp(`^${QUANTITY_SRC}`);

// Units, matched as whole words, case-insensitive, longest first (sorted
// below) so "tbsp" wins over "t"; a space inside one matches any spacing
// ("ст. л." and "ст.л."), and a trailing "." is allowed ("шт.", "oz.").
// Russian units come with their grammatical forms: "1 столовая ложка",
// "2 столовые ложки", "5 столовых ложек".
const UNITS = [
  // English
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
  // Russian: weight and volume
  'г',
  'гр',
  'грамм',
  'грамма',
  'граммов',
  'кг',
  'килограмм',
  'килограмма',
  'килограммов',
  'мг',
  'мл',
  'миллилитр',
  'миллилитра',
  'миллилитров',
  'л',
  'литр',
  'литра',
  'литров',
  // Russian: spoons and cups
  'ст. л.',
  'ст. ложка',
  'ст. ложки',
  'ст. ложек',
  'столовая ложка',
  'столовые ложки',
  'столовых ложек',
  'ч. л.',
  'ч. ложка',
  'ч. ложки',
  'ч. ложек',
  'чайная ложка',
  'чайные ложки',
  'чайных ложек',
  'стакан',
  'стакана',
  'стаканов',
  // Russian: counts
  'шт',
  'штука',
  'штуки',
  'штук',
  'щепотка',
  'щепотки',
  'щепоток',
  'зубчик',
  'зубчика',
  'зубчиков',
  'пучок',
  'пучка',
  'пучков',
  'банка',
  'банки',
  'банок',
  'упаковка',
  'упаковки',
  'упаковок',
];
const UNIT_SRC = `(?:${[...UNITS]
  .sort((a, b) => b.length - a.length)
  .map((u) => u.replace(/[.]/g, '\\.').replace(/ /g, '\\s*'))
  .join('|')})`;
const UNIT = new RegExp(String.raw`^(${UNIT_SRC})\.?(?=\s|$|,)`, 'iu');

// An amount written after the name, at the end of the text: "Творог, 250 г",
// "Sugar — 2 tbsp", "Куриное яйцо 2 штуки", "Соль, щепотка". Groups: name,
// separator, quantity, unit after a quantity, unit alone. The name must not
// end in a digit, so "Мука 1 000 г" isn't read as "Мука 1" and "000 г".
const TRAILING_AMOUNT = new RegExp(
  String.raw`^(.*?[^\d\s])(\s*[-–—:,]\s*|\s+)(?:(${QUANTITY_SRC})(?:\s*(${UNIT_SRC})\.?)?|(${UNIT_SRC})\.?)$`,
  'iu'
);
// A name that itself ends in an amount ("Сахар 100 г" in "Сахар 100 г - 150 г",
// "Мука 1 кг" in "Мука 1 кг 200 г"): too unsure to split, so the line stays whole.
const ENDS_IN_AMOUNT = new RegExp(String.raw`(?:^|\s)${QUANTITY_SRC}\s*${UNIT_SRC}\.?$`, 'iu');

// "As much as you like", at the end of a line: kept in the note, never read as
// an amount. "или" / "or" before it stays with it ("1 ч. л. или по вкусу").
const TO_TASTE = /^(.*?[^\s,:—–-])[\s,:—–-]*\s((?:(?:или|or)\s+)?(?:по вкусу|to taste))$/iu;

// Where a note may start after an amount: a comma that isn't a decimal one
// ("1,5"), or a spaced dash.
const NOTE_BOUNDARY = /,(?!\d)|\s[-–—]\s/g;

export interface ParsedIngredient {
  quantity: string | null;
  unit: string | null;
  name: string;
  note: string | null;
}

interface TrailingAmount {
  /** The text with the amount taken out. */
  rest: string;
  quantity: string | null;
  unit: string | null;
}

/**
 * An amount at the very end of `text`, or null. With only a space before it,
 * it needs a number and a unit ("Яйцо 2 штуки", not "Vitamin B 12"); a unit
 * alone ("Соль, щепотка") needs a dash, comma or colon.
 */
function matchTrailingAmount(text: string): TrailingAmount | null {
  const m = text.match(TRAILING_AMOUNT);
  if (!m) return null;
  const [, name, separator, quantity, unitAfterQuantity, unitAlone] = m;
  if (!separator.trim() && !(quantity && unitAfterQuantity)) return null;
  if (ENDS_IN_AMOUNT.test(name)) return null;
  return {
    rest: name.trim(),
    quantity: quantity ? quantity.replace(/\s+/g, ' ').trim() : null,
    unit: (unitAfterQuantity ?? unitAlone ?? null)?.replace(/\s+/g, ' ') ?? null,
  };
}

/**
 * An amount written after the name: at the end of the line, before a closing
 * note in brackets ("Сахар — 2 ст. л. (с горкой)"), or before a comma or a
 * spaced dash ("Мука 200 г, просеянная", "Chicken, 1 lb, diced"). What follows
 * it stays for the note.
 */
function findTrailingAmount(text: string): TrailingAmount | null {
  const whole = matchTrailingAmount(text);
  if (whole) return whole;

  const paren = text.match(/^(.*?)\s*(\([^)]*\))$/);
  if (paren && paren[1]) {
    const found = matchTrailingAmount(paren[1]);
    if (found) return { ...found, rest: `${found.rest} ${paren[2]}` };
  }

  for (const boundary of text.matchAll(NOTE_BOUNDARY)) {
    // Another amount after it ("Сахар 100 г - 150 г") is a range or a second
    // amount, not a note: too unsure to read.
    if (QUANTITY.test(text.slice(boundary.index + boundary[0].length).trim())) continue;
    const found = matchTrailingAmount(text.slice(0, boundary.index).trim());
    if (found) return { ...found, rest: `${found.rest}${text.slice(boundary.index)}` };
  }
  return null;
}

export function parseIngredientLine(line: string): ParsedIngredient {
  let rest = line.replace(/\s+/g, ' ').trim();

  let toTaste: string | null = null;
  const taste = rest.match(TO_TASTE);
  if (taste) {
    rest = taste[1];
    toTaste = taste[2];
  }

  let quantity: string | null = null;
  let unit: string | null = null;
  const q = rest.match(QUANTITY);
  if (q) {
    quantity = q[0].replace(/\s+/g, ' ').trim();
    rest = rest.slice(q[0].length).trim();
    const u = rest.match(UNIT);
    if (u) {
      unit = u[1].replace(/\s+/g, ' ');
      rest = rest.slice(u[0].length).trim();
      if (rest.toLowerCase().startsWith('of ')) rest = rest.slice(3);
    }
  } else {
    const trailing = findTrailingAmount(rest);
    if (trailing) ({ rest, quantity, unit } = trailing);
  }

  // The note: after the first comma or spaced dash, or in closing brackets.
  let note: string | null = null;
  const split = rest.match(/,|\s[-–—]\s/);
  if (split?.index) {
    note = rest.slice(split.index + split[0].length).trim() || null;
    rest = rest.slice(0, split.index).trim();
  }
  const paren = rest.match(/^(.*?)\s*\(([^)]*)\)\s*$/);
  if (paren && paren[1]) {
    note = [paren[2].trim(), note].filter(Boolean).join(', ') || null;
    rest = paren[1].trim();
  }
  note = [note, toTaste].filter(Boolean).join(', ') || null;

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
