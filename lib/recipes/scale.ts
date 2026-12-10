import type { IngredientItem } from './types';

/**
 * Display-only scaling and unit conversion of an ingredient's amount. The
 * saved quantity and unit stay as typed; everything here computes what to
 * show. Anything it can't read with confidence comes back unchanged, so a guess
 * never loses text.
 */

export type UnitSystem = 'original' | 'metric' | 'us';

export interface ParsedQuantity {
  /** The number, or the low end of a range. */
  low: number;
  /** The high end of a range; equals `low` for a single number. */
  high: number;
  /** The text wrote its decimals with a comma ("1,5"), so the result does too. */
  decimalComma: boolean;
}

const VULGAR: Record<string, number> = {
  '½': 1 / 2,
  '⅓': 1 / 3,
  '⅔': 2 / 3,
  '¼': 1 / 4,
  '¾': 3 / 4,
  '⅕': 1 / 5,
  '⅖': 2 / 5,
  '⅗': 3 / 5,
  '⅘': 4 / 5,
  '⅙': 1 / 6,
  '⅚': 5 / 6,
  '⅛': 1 / 8,
  '⅜': 3 / 8,
  '⅝': 5 / 8,
  '⅞': 7 / 8,
};
const VULGAR_CLASS = Object.keys(VULGAR).join('');

const MIXED_VULGAR = new RegExp(`^(\\d+)\\s*([${VULGAR_CLASS}])$`);
const ONLY_VULGAR = new RegExp(`^([${VULGAR_CLASS}])$`);
const MIXED_FRACTION = /^(\d+)\s+(\d+)\/(\d+)$/;
const FRACTION = /^(\d+)\/(\d+)$/;
const DECIMAL = /^(\d*)([.,])(\d+)$/;
const INTEGER = /^\d+$/;
const RANGE_SEPARATOR = /\s*[-–—]\s*|\s+(?:to|до)\s+/;

/** One number: "2", "1.5", "1,5", "1/2", "½", "1½", "1 1/2". Null when it is anything else. */
function parseNumber(raw: string): { value: number; comma: boolean } | null {
  const s = raw.trim();
  let m: RegExpMatchArray | null;
  if (INTEGER.test(s)) return { value: Number(s), comma: false };
  if ((m = s.match(ONLY_VULGAR))) return { value: VULGAR[m[1]], comma: false };
  if ((m = s.match(MIXED_VULGAR))) return { value: Number(m[1]) + VULGAR[m[2]], comma: false };
  if ((m = s.match(MIXED_FRACTION))) {
    const den = Number(m[3]);
    const num = Number(m[2]);
    return den > 0 && num < den ? { value: Number(m[1]) + num / den, comma: false } : null;
  }
  if ((m = s.match(FRACTION))) {
    const den = Number(m[2]);
    return den > 0 ? { value: Number(m[1]) / den, comma: false } : null;
  }
  if ((m = s.match(DECIMAL))) {
    // "1,500" is far more likely a thousands separator than 1.5: leave it alone.
    if (m[2] === ',' && m[3].length === 3 && m[1] !== '' && m[1] !== '0') return null;
    return { value: Number(`${m[1] || '0'}.${m[3]}`), comma: m[2] === ',' };
  }
  return null;
}

/**
 * A quantity written as a number, a fraction, a mixed number or a range
 * ("2", "1,5", "1/2", "1½", "2–3"). Null for anything else, or when the
 * whole text isn't understood.
 */
export function parseQuantity(text: string | null | undefined): ParsedQuantity | null {
  if (!text) return null;
  const parts = text.trim().split(RANGE_SEPARATOR);
  if (parts.length > 2 || parts.some((p) => p === '')) return null;
  const nums = parts.map(parseNumber);
  if (nums.some((n) => n === null)) return null;
  const [a, b] = nums as { value: number; comma: boolean }[];
  const low = a.value;
  const high = b ? b.value : low;
  // A range runs upwards ("1-1/2" would read as 1 to ½: not a range, so leave it).
  if (!(low > 0) || high < low) return null;
  return { low, high, decimalComma: a.comma || Boolean(b?.comma) };
}

const NICE: [number, string][] = [
  [0, ''],
  [1 / 8, '⅛'],
  [1 / 4, '¼'],
  [1 / 3, '⅓'],
  [3 / 8, '⅜'],
  [1 / 2, '½'],
  [5 / 8, '⅝'],
  [2 / 3, '⅔'],
  [3 / 4, '¾'],
  [7 / 8, '⅞'],
  [1, ''],
];
const TOLERANCE = 0.03;

/** A plain decimal with trailing zeros trimmed, a comma if asked. */
function decimal(n: number, places: number, comma: boolean): string {
  let s = n.toFixed(places);
  if (s.includes('.')) s = s.replace(/0+$/, '').replace(/\.$/, '');
  return comma ? s.replace('.', ',') : s;
}

/** 1.5 → "1½", 0.3333 → "⅓", 12.4 → "12½", 25.2 → "25". Decimals only when no nice fraction is close. */
export function formatNumber(n: number, comma = false): string {
  if (!Number.isFinite(n) || n <= 0) return '0';
  if (n >= 20) return decimal(Math.round(n), 0, comma);
  // Someone who writes "1,5" gets decimals back, not fractions.
  if (comma) return decimal(n, n < 10 ? 2 : 1, comma);
  if (n >= 10) {
    const half = Math.round(n * 2) / 2;
    return half % 1 ? `${Math.floor(half)}½` : String(half);
  }
  const whole = Math.floor(n);
  const frac = n - whole;
  for (const [value, glyph] of NICE) {
    if (Math.abs(frac - value) > TOLERANCE) continue;
    const w = value === 1 ? whole + 1 : whole;
    if (glyph) return `${w || ''}${glyph}`;
    if (w > 0) return String(w);
  }
  const s = decimal(n, n < 1 ? 2 : 1, comma);
  return s === '0' ? decimal(n, 3, comma) : s;
}

type Dimension = 'volume' | 'mass';
type Family = 'metric' | 'us';
type UnitId = 'g' | 'kg' | 'ml' | 'l' | 'tsp' | 'tbsp' | 'floz' | 'cup' | 'oz' | 'lb';

interface UnitDef {
  id: UnitId;
  dim: Dimension;
  family: Family;
  /** Millilitres or grams in one of it. */
  base: number;
  /** Written in Russian, so a metric result is too. */
  ru?: boolean;
}

const BASE: Record<UnitId, number> = {
  g: 1,
  kg: 1000,
  ml: 1,
  l: 1000,
  tsp: 5,
  tbsp: 15,
  floz: 30,
  cup: 240,
  oz: 28.35,
  lb: 453.6,
};
const DIM: Record<UnitId, [Dimension, Family]> = {
  g: ['mass', 'metric'],
  kg: ['mass', 'metric'],
  ml: ['volume', 'metric'],
  l: ['volume', 'metric'],
  tsp: ['volume', 'us'],
  tbsp: ['volume', 'us'],
  floz: ['volume', 'us'],
  cup: ['volume', 'us'],
  oz: ['mass', 'us'],
  lb: ['mass', 'us'],
};

// Lower case, without dots or spaces ("ст. л." → "стл").
const ALIASES: Record<UnitId, { en: string[]; ru?: string[] }> = {
  g: {
    en: ['g', 'gr', 'gram', 'grams', 'gramme', 'grammes'],
    ru: ['г', 'гр', 'грамм', 'грамма', 'граммов'],
  },
  kg: {
    en: ['kg', 'kilo', 'kilos', 'kilogram', 'kilograms'],
    ru: ['кг', 'килограмм', 'килограмма', 'килограммов'],
  },
  ml: {
    en: ['ml', 'milliliter', 'milliliters', 'millilitre', 'millilitres'],
    ru: ['мл', 'миллилитр', 'миллилитра', 'миллилитров'],
  },
  l: { en: ['l', 'liter', 'liters', 'litre', 'litres'], ru: ['л', 'литр', 'литра', 'литров'] },
  tsp: {
    en: ['tsp', 'tsps', 'teaspoon', 'teaspoons'],
    ru: ['чл', 'чложка', 'чложки', 'чложек', 'чайнаяложка', 'чайныеложки', 'чайныхложек'],
  },
  tbsp: {
    en: ['tbsp', 'tbsps', 'tbs', 'tablespoon', 'tablespoons'],
    ru: ['стл', 'стложка', 'стложки', 'стложек', 'столоваяложка', 'столовыеложки', 'столовыхложек'],
  },
  floz: { en: ['floz', 'fluidounce', 'fluidounces'] },
  cup: { en: ['cup', 'cups'], ru: ['стакан', 'стакана', 'стаканов'] },
  oz: { en: ['oz', 'ounce', 'ounces'], ru: ['унция', 'унции', 'унций'] },
  lb: { en: ['lb', 'lbs', 'pound', 'pounds'], ru: ['фунт', 'фунта', 'фунтов'] },
};

const UNITS = new Map<string, UnitDef>();
for (const [id, { en, ru }] of Object.entries(ALIASES) as [UnitId, (typeof ALIASES)[UnitId]][]) {
  const [dim, family] = DIM[id];
  for (const a of en) UNITS.set(a, { id, dim, family, base: BASE[id] });
  for (const a of ru ?? []) UNITS.set(a, { id, dim, family, base: BASE[id], ru: true });
}

function findUnit(unit: string | null | undefined): UnitDef | null {
  return unit ? (UNITS.get(unit.toLowerCase().replace(/[.\s]/g, '')) ?? null) : null;
}

const RU_LABEL: Partial<Record<UnitId, string>> = { g: 'г', kg: 'кг', ml: 'мл', l: 'л' };

/** The unit of the target system that suits an amount (in grams or millilitres) best. */
function pickUnit(dim: Dimension, family: Family, base: number): UnitId {
  if (family === 'metric') {
    if (dim === 'mass') return base >= 1000 ? 'kg' : 'g';
    return base >= 1000 ? 'l' : 'ml';
  }
  if (dim === 'mass') return base / BASE.oz >= 16 ? 'lb' : 'oz';
  const tsp = base / BASE.tsp;
  return tsp < 3 ? 'tsp' : tsp < 12 ? 'tbsp' : 'cup';
}

/** Metric amounts read best rounded: halves under 10, whole under 100, fives above. */
function roundMetric(v: number): number {
  if (v < 10) return Math.round(v * 2) / 2;
  if (v < 100) return Math.round(v);
  return Math.round(v / 5) * 5;
}

function formatIn(unit: UnitId, base: number, comma: boolean): string {
  const n = base / BASE[unit];
  if (unit === 'kg' || unit === 'l') return decimal(n, 2, comma);
  if (unit === 'g' || unit === 'ml') {
    const rounded = roundMetric(n);
    // A tiny amount keeps its decimals rather than rounding to "0".
    return decimal(rounded > 0 ? rounded : n, rounded > 0 ? 1 : 2, comma);
  }
  return formatNumber(n, comma);
}

function formatRange(low: string, high: string): string {
  return low === high ? low : `${low}–${high}`;
}

export interface DisplayAmount {
  quantity: string | null;
  unit: string | null;
}

/** Whether the unit system view could change this ingredient's unit. */
export function isConvertible(item: Pick<IngredientItem, 'quantity' | 'unit'>): boolean {
  return parseQuantity(item.quantity) !== null && findUnit(item.unit) !== null;
}

/**
 * What to show for one ingredient: its quantity times `factor`, in the chosen
 * unit system. A quantity that isn't understood is left as typed (unit too); a
 * unit that isn't known is scaled but not converted.
 */
export function displayAmount(
  item: Pick<IngredientItem, 'quantity' | 'unit'>,
  factor = 1,
  system: UnitSystem = 'original'
): DisplayAmount {
  const written = { quantity: item.quantity, unit: item.unit };
  const parsed = parseQuantity(item.quantity);
  if (!parsed || !Number.isFinite(factor) || factor <= 0) return written;

  const def = system === 'original' ? null : findUnit(item.unit);
  if (!def || def.family === system) {
    if (factor === 1) return written;
    return {
      quantity: formatRange(
        formatNumber(parsed.low * factor, parsed.decimalComma),
        formatNumber(parsed.high * factor, parsed.decimalComma)
      ),
      unit: item.unit,
    };
  }

  // A range keeps one unit: the larger end picks it.
  const lowBase = parsed.low * factor * def.base;
  const highBase = parsed.high * factor * def.base;
  const unit = pickUnit(def.dim, system as Family, highBase);
  const label = def.ru ? (RU_LABEL[unit] ?? unit) : unit;
  const quantity = formatRange(
    formatIn(unit, lowBase, parsed.decimalComma),
    formatIn(unit, highBase, parsed.decimalComma)
  );
  // Plural follows what is shown: "1 cup" even when the exact amount is 1.04.
  const plural = unit === 'cup' && highBase / BASE.cup > 1 && quantity.split('–').pop() !== '1';
  return { quantity, unit: plural ? 'cups' : label };
}

/** "1½ cups", or whichever part is there; empty when neither is. */
export function joinAmount(amount: DisplayAmount): string {
  return [amount.quantity, amount.unit].filter(Boolean).join(' ');
}

/** servings / base, or 1 when either is missing or not usable. */
export function scaleFactor(servings: number | null, base: number | null): number {
  if (!servings || !base || servings <= 0 || base <= 0) return 1;
  return servings / base;
}
