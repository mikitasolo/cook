import { describe, expect, it } from 'vitest';
import {
  displayAmount,
  formatNumber,
  isConvertible,
  joinAmount,
  parseQuantity,
  scaleFactor,
  type UnitSystem,
} from '@/lib/recipes/scale';
import { parseIngredientLine } from '@/lib/recipes/parseIngredients';

const q = (text: string) => {
  const p = parseQuantity(text);
  return p && [p.low, p.high];
};

describe('parseQuantity', () => {
  it('reads integers, decimals with a dot or a comma', () => {
    expect(q('2')).toEqual([2, 2]);
    expect(q('1.5')).toEqual([1.5, 1.5]);
    expect(q('1,5')).toEqual([1.5, 1.5]);
    expect(q('.5')).toEqual([0.5, 0.5]);
    expect(q(',25')).toEqual([0.25, 0.25]);
    expect(parseQuantity('1,5')?.decimalComma).toBe(true);
    expect(parseQuantity('1.5')?.decimalComma).toBe(false);
  });

  it('reads fractions, unicode fractions and mixed numbers', () => {
    expect(q('1/2')).toEqual([0.5, 0.5]);
    expect(q('½')).toEqual([0.5, 0.5]);
    expect(q('⅔')?.[0]).toBeCloseTo(2 / 3);
    expect(q('1½')).toEqual([1.5, 1.5]);
    expect(q('1 ½')).toEqual([1.5, 1.5]);
    expect(q('1 1/2')).toEqual([1.5, 1.5]);
    expect(q('2 3/4')).toEqual([2.75, 2.75]);
  });

  it('reads ranges with hyphens, dashes and "to" / "до"', () => {
    expect(q('2-3')).toEqual([2, 3]);
    expect(q('2–3')).toEqual([2, 3]);
    expect(q('2 - 3')).toEqual([2, 3]);
    expect(q('1½-2')).toEqual([1.5, 2]);
    expect(q('1 to 2')).toEqual([1, 2]);
    expect(q('2 до 3')).toEqual([2, 3]);
    expect(q('2-2')).toEqual([2, 2]);
  });

  it('refuses anything it is not sure about', () => {
    for (const text of [
      '',
      '  ',
      'a pinch',
      'abc',
      '2 cups',
      '0',
      '0/3',
      '1/0',
      '1,500',
      '1-1/2',
      '3-2',
      '1-2-3',
      '2-',
      '-2',
      '1..5',
      '1.2.3',
      '5/4/3',
      '1 3/2',
      '~2',
      '2x',
    ]) {
      expect(parseQuantity(text), text).toBeNull();
    }
    expect(parseQuantity(null)).toBeNull();
    expect(parseQuantity(undefined)).toBeNull();
  });

  it('still reads a leading-zero comma decimal', () => {
    expect(q('0,125')).toEqual([0.125, 0.125]);
  });
});

describe('formatNumber', () => {
  it('prefers nice fractions', () => {
    expect(formatNumber(0.5)).toBe('½');
    expect(formatNumber(1.5)).toBe('1½');
    expect(formatNumber(1 / 3)).toBe('⅓');
    expect(formatNumber(0.3333)).toBe('⅓');
    expect(formatNumber(2 / 3)).toBe('⅔');
    expect(formatNumber(2.25)).toBe('2¼');
    expect(formatNumber(0.75)).toBe('¾');
    expect(formatNumber(0.125)).toBe('⅛');
    expect(formatNumber(3.875)).toBe('3⅞');
  });

  it('shows whole numbers plainly, including ones just under', () => {
    expect(formatNumber(1)).toBe('1');
    expect(formatNumber(4)).toBe('4');
    expect(formatNumber(1.99)).toBe('2');
    expect(formatNumber(2.01)).toBe('2');
  });

  it('rounds big numbers', () => {
    expect(formatNumber(12.4)).toBe('12½');
    expect(formatNumber(12.1)).toBe('12');
    expect(formatNumber(19.6)).toBe('19½');
    expect(formatNumber(25.2)).toBe('25');
    expect(formatNumber(250.4)).toBe('250');
  });

  it('falls back to short decimals when no fraction is close', () => {
    expect(formatNumber(0.3)).toBe('0.3');
    expect(formatNumber(0.1)).toBe('⅛');
    expect(formatNumber(0.06)).toBe('0.06');
    expect(formatNumber(1.06)).toBe('1.1');
    expect(formatNumber(0.01)).toBe('0.01');
    expect(formatNumber(0.001)).toBe('0.001');
  });

  it('keeps a decimal comma when asked', () => {
    expect(formatNumber(0.3, true)).toBe('0,3');
    expect(formatNumber(1.1, true)).toBe('1,1');
  });

  it('never throws on odd input', () => {
    expect(formatNumber(0)).toBe('0');
    expect(formatNumber(-1)).toBe('0');
    expect(formatNumber(NaN)).toBe('0');
    expect(formatNumber(Infinity)).toBe('0');
  });
});

describe('scaleFactor', () => {
  it('is the ratio of servings, or 1 when unusable', () => {
    expect(scaleFactor(8, 4)).toBe(2);
    expect(scaleFactor(2, 4)).toBe(0.5);
    expect(scaleFactor(null, 4)).toBe(1);
    expect(scaleFactor(4, null)).toBe(1);
    expect(scaleFactor(4, 0)).toBe(1);
    expect(scaleFactor(0, 4)).toBe(1);
  });
});

const amount = (
  quantity: string | null,
  unit: string | null,
  factor = 1,
  system: UnitSystem = 'original'
) => joinAmount(displayAmount({ quantity, unit }, factor, system));

describe('displayAmount: scaling', () => {
  it('returns the text exactly as typed at factor 1', () => {
    expect(displayAmount({ quantity: '1,5', unit: 'cup' })).toEqual({
      quantity: '1,5',
      unit: 'cup',
    });
    expect(displayAmount({ quantity: '1½', unit: null })).toEqual({ quantity: '1½', unit: null });
  });

  it('scales and formats', () => {
    expect(amount('1', 'cup', 2)).toBe('2 cup');
    expect(amount('1', 'cup', 1.5)).toBe('1½ cup');
    expect(amount('1', 'cup', 1 / 3)).toBe('⅓ cup');
    expect(amount('1/2', 'tsp', 3)).toBe('1½ tsp');
    expect(amount('2', null, 0.5)).toBe('1');
    expect(amount('3', 'шт', 1.5)).toBe('4½ шт');
  });

  it('scales ranges, collapsing equal ends', () => {
    expect(amount('2-3', 'cloves', 2)).toBe('4–6 cloves');
    expect(amount('2-3', 'cloves', 0.01)).toBe('0.02–0.03 cloves');
  });

  it('keeps a decimal comma', () => {
    expect(amount('1,1', 'л', 1.5)).toBe('1,65 л');
    expect(amount('0,3', null, 1.5)).toBe('0,45');
  });

  it('leaves anything unparsed alone, unit included', () => {
    expect(displayAmount({ quantity: 'a pinch', unit: 'g' }, 2, 'us')).toEqual({
      quantity: 'a pinch',
      unit: 'g',
    });
    expect(displayAmount({ quantity: null, unit: 'pinch' }, 2, 'metric')).toEqual({
      quantity: null,
      unit: 'pinch',
    });
    expect(displayAmount({ quantity: null, unit: null }, 2)).toEqual({
      quantity: null,
      unit: null,
    });
    expect(displayAmount({ quantity: '1-1/2', unit: 'cup' }, 2)).toEqual({
      quantity: '1-1/2',
      unit: 'cup',
    });
  });

  it('ignores an unusable factor', () => {
    for (const f of [0, -1, NaN, Infinity]) {
      expect(displayAmount({ quantity: '2', unit: 'g' }, f)).toEqual({ quantity: '2', unit: 'g' });
    }
  });
});

describe('displayAmount: converting', () => {
  it('converts US to metric', () => {
    expect(amount('1', 'cup', 1, 'metric')).toBe('240 ml');
    expect(amount('1', 'tsp', 1, 'metric')).toBe('5 ml');
    expect(amount('1/2', 'tsp', 1, 'metric')).toBe('2.5 ml');
    expect(amount('2', 'tbsp', 1, 'metric')).toBe('30 ml');
    expect(amount('1', 'lb', 1, 'metric')).toBe('455 g');
    expect(amount('4', 'oz', 1, 'metric')).toBe('115 g');
    expect(amount('5', 'cups', 1, 'metric')).toBe('1.2 l');
    expect(amount('3', 'lb', 1, 'metric')).toBe('1.36 kg');
  });

  it('converts metric to US', () => {
    expect(amount('240', 'ml', 1, 'us')).toBe('1 cup');
    expect(amount('480', 'ml', 1, 'us')).toBe('2 cups');
    expect(amount('15', 'ml', 1, 'us')).toBe('1 tbsp');
    expect(amount('5', 'ml', 1, 'us')).toBe('1 tsp');
    expect(amount('100', 'g', 1, 'us')).toBe('3½ oz');
    expect(amount('500', 'g', 1, 'us')).toBe('1⅛ lb');
    expect(amount('1', 'kg', 1, 'us')).toBe('2.2 lb');
    expect(amount('1', 'l', 1, 'us')).toBe('4.2 cups');
  });

  it('scales, then converts, so the unit fits the amount', () => {
    expect(amount('1', 'lb', 10, 'metric')).toBe('4.54 kg');
    expect(amount('3', 'cups', 2, 'metric')).toBe('1.44 l');
    expect(amount('15', 'ml', 4, 'us')).toBe('¼ cup');
  });

  it('converts ranges into one unit', () => {
    expect(amount('200-300', 'ml', 1, 'us')).toBe('0.83–1¼ cups');
    expect(amount('1-2', 'cup', 1, 'metric')).toBe('240–480 ml');
  });

  it('understands Russian abbreviations, and answers metric in Russian', () => {
    expect(amount('2', 'ст. л.', 1, 'metric')).toBe('30 мл');
    expect(amount('1', 'ч.л.', 1, 'metric')).toBe('5 мл');
    expect(amount('1', 'стакан', 1, 'metric')).toBe('240 мл');
    expect(amount('1,5', 'кг', 1, 'us')).toBe('3,31 lb');
    expect(amount('200', 'г', 1, 'us')).toBe('7.1 oz');
    expect(amount('480', 'мл', 1, 'us')).toBe('2 cups');
    expect(amount('1', 'фунт', 1, 'metric')).toBe('455 г');
  });

  it('is case and dot insensitive', () => {
    expect(amount('1', 'Tbsp.', 1, 'metric')).toBe('15 ml');
    expect(amount('1', 'Fl. Oz', 1, 'metric')).toBe('30 ml');
    expect(amount('2', 'TEASPOONS', 1, 'metric')).toBe('10 ml');
  });

  it('does not convert within the same system or "as written"', () => {
    expect(amount('100', 'g', 1, 'metric')).toBe('100 g');
    expect(amount('100', 'g', 2, 'metric')).toBe('200 g');
    expect(amount('1', 'cup', 1, 'us')).toBe('1 cup');
    expect(amount('1', 'cup', 1, 'original')).toBe('1 cup');
    expect(amount('2', 'ст. л.', 1, 'us')).toBe('2 ст. л.');
  });

  it('scales but does not convert unknown units', () => {
    expect(amount('2', 'cloves', 2, 'metric')).toBe('4 cloves');
    expect(amount('1', 'bunch', 1, 'us')).toBe('1 bunch');
    expect(amount('3', 'пучка', 2, 'metric')).toBe('6 пучка');
  });
});

describe('displayAmount: edge cases found in review', () => {
  it('says "1 cup", not "1 cups", when the amount rounds to 1', () => {
    expect(amount('250', 'ml', 1, 'us')).toBe('1 cup');
  });
  it('never rounds a tiny metric amount to zero', () => {
    expect(amount('1/8', 'tsp', 0.25, 'metric')).not.toMatch(/^0 /);
  });
});

describe('isConvertible', () => {
  it('needs a readable quantity and a known unit', () => {
    expect(isConvertible({ quantity: '1', unit: 'cup' })).toBe(true);
    expect(isConvertible({ quantity: '1', unit: 'bunch' })).toBe(false);
    expect(isConvertible({ quantity: 'some', unit: 'g' })).toBe(false);
    expect(isConvertible({ quantity: null, unit: 'g' })).toBe(false);
    expect(isConvertible({ quantity: '2', unit: null })).toBe(false);
  });
});

describe('displayAmount: Russian units read by parseIngredientLine (COOK-43)', () => {
  const shown = (line: string, factor: number, system: UnitSystem) =>
    joinAmount(displayAmount(parseIngredientLine(line), factor, system));

  it('converts г, кг, мл and л like g, kg, ml and l', () => {
    expect(shown('Творог, 250 г', 1, 'us')).toBe('8.8 oz');
    expect(shown('Картофель — 1 кг', 1, 'us')).toBe('2.2 lb');
    expect(shown('Молоко: 240 мл', 1, 'us')).toBe('1 cup');
    expect(shown('Вода 1 л', 1, 'us')).toBe('4.2 cups');
    expect(shown('Творог, 250 г', 2, 'metric')).toBe('500 г');
    expect(shown('Творог, 250 г', 4, 'metric')).toBe('1000 г');
  });

  // regression: the plural spoons were misspelt in the aliases ("столовыхложки"
  // for "столовые ложки"), so the fixture's "2 столовые ложки" didn't convert.
  it('converts every form of the Russian spoons', () => {
    expect(shown('Сахар, 2 столовые ложки', 1, 'metric')).toBe('30 мл');
    expect(shown('Сахар, 1 столовая ложка', 1, 'metric')).toBe('15 мл');
    expect(shown('Сахар, 5 столовых ложек', 1, 'metric')).toBe('75 мл');
    expect(shown('Сахар, 2 ст. ложки', 1, 'metric')).toBe('30 мл');
    expect(shown('Соль, 2 чайные ложки', 1, 'metric')).toBe('10 мл');
    expect(shown('Соль, 1 чайная ложка', 1, 'metric')).toBe('5 мл');
    expect(shown('Соль, 5 чайных ложек', 1, 'metric')).toBe('25 мл');
  });

  it('scales counts but never converts them, and leaves an amount with no number alone', () => {
    expect(shown('Куриное яйцо, 2 штуки', 2, 'us')).toBe('4 штуки');
    expect(shown('Шафран, 5 мг', 2, 'us')).toBe('10 мг');
    expect(shown('Соль,  щепотка', 3, 'us')).toBe('щепотка');
    expect(isConvertible(parseIngredientLine('Соль,  щепотка'))).toBe(false);
    expect(isConvertible(parseIngredientLine('Куриное яйцо, 2 штуки'))).toBe(false);
  });
});
