import { describe, expect, it } from 'vitest';
import {
  parseIngredientBlock,
  parseIngredientLine,
  parseStepBlock,
} from '@/lib/recipes/parseIngredients';

describe('parseIngredientLine', () => {
  it.each([
    ['200 g flour, sifted', { quantity: '200', unit: 'g', name: 'flour', note: 'sifted' }],
    ['2 eggs', { quantity: '2', unit: null, name: 'eggs', note: null }],
    ['1 1/2 cups of milk', { quantity: '1 1/2', unit: 'cups', name: 'milk', note: null }],
    ['½ tsp salt', { quantity: '½', unit: 'tsp', name: 'salt', note: null }],
    ['1½ tbsp. olive oil', { quantity: '1½', unit: 'tbsp', name: 'olive oil', note: null }],
    [
      '2-3 cloves garlic (optional)',
      { quantity: '2-3', unit: 'cloves', name: 'garlic', note: 'optional' },
    ],
    ['1,5 л воды', { quantity: '1,5', unit: 'л', name: 'воды', note: null }],
    ['2 ст. л. сахара', { quantity: '2', unit: 'ст. л.', name: 'сахара', note: null }],
    [
      '3 зубчика чеснока, мелко нарезать',
      { quantity: '3', unit: 'зубчика', name: 'чеснока', note: 'мелко нарезать' },
    ],
    ['Salt and pepper', { quantity: null, unit: null, name: 'Salt and pepper', note: null }],
    ['1 large onion', { quantity: '1', unit: null, name: 'large onion', note: null }],
    [
      '4 lemons, zest and juice',
      { quantity: '4', unit: null, name: 'lemons', note: 'zest and juice' },
    ],
  ])('%s', (line, expected) => {
    expect(parseIngredientLine(line)).toEqual(expected);
  });

  // regression: the quantity pattern tried a bare integer before a fraction, so
  // "1/2 tsp salt" became quantity "1" and unit "/2 tsp" (COOK-29).
  it.each([
    ['1/2 tsp salt', { quantity: '1/2', unit: 'tsp', name: 'salt', note: null }],
    ['3/4 cup sugar', { quantity: '3/4', unit: 'cup', name: 'sugar', note: null }],
    ['2 1/2 cups flour', { quantity: '2 1/2', unit: 'cups', name: 'flour', note: null }],
    ['1 ½ cups milk', { quantity: '1 ½', unit: 'cups', name: 'milk', note: null }],
    ['¾ cup water', { quantity: '¾', unit: 'cup', name: 'water', note: null }],
    ['1/2-1 tsp chili', { quantity: '1/2-1', unit: 'tsp', name: 'chili', note: null }],
    ['1-1,5 л воды', { quantity: '1-1,5', unit: 'л', name: 'воды', note: null }],
    ['2 to 3 cloves garlic', { quantity: '2 to 3', unit: 'cloves', name: 'garlic', note: null }],
    [
      '2 до 3 зубчиков чеснока',
      { quantity: '2 до 3', unit: 'зубчиков', name: 'чеснока', note: null },
    ],
    ['~200 g flour', { quantity: '~200', unit: 'g', name: 'flour', note: null }],
    ['½-1 tsp chili', { quantity: '½-1', unit: 'tsp', name: 'chili', note: null }],
    ['1½–2 cups milk', { quantity: '1½–2', unit: 'cups', name: 'milk', note: null }],
    ['1/2/3 cups x', { quantity: null, unit: null, name: '1/2/3 cups x', note: null }],
    ['0,5 л молока', { quantity: '0,5', unit: 'л', name: 'молока', note: null }],
  ])('reads fractions and ranges: %s', (line, expected) => {
    expect(parseIngredientLine(line)).toEqual(expected);
  });

  it.each([
    '1/2 tsp salt',
    '1 1/2 cups of milk',
    '1/0 g x',
    '1/2',
    '2 1/2',
    '1-1/2 cups tea',
    '1/2/3 cups x',
  ])('never loses text: %s', (line) => {
    const p = parseIngredientLine(line);
    const joined = [p.quantity, p.unit, p.name, p.note].filter(Boolean).join(' ');
    expect(joined.replace(/[\s,()]|\bof\b/g, '')).toBe(line.replace(/[\s,()]|\bof\b/g, ''));
  });

  it.each([
    // separators: comma, dash, colon, space
    ['Творог, 250 г', { quantity: '250', unit: 'г', name: 'Творог', note: null }],
    ['Творог — 250 г', { quantity: '250', unit: 'г', name: 'Творог', note: null }],
    ['Творог - 250 г', { quantity: '250', unit: 'г', name: 'Творог', note: null }],
    ['Творог: 250 г', { quantity: '250', unit: 'г', name: 'Творог', note: null }],
    ['Творог 250 г', { quantity: '250', unit: 'г', name: 'Творог', note: null }],
    ['Творог 250г', { quantity: '250', unit: 'г', name: 'Творог', note: null }],
    ['Sugar — 2 tbsp', { quantity: '2', unit: 'tbsp', name: 'Sugar', note: null }],
    ['Flour: 1 1/2 cups', { quantity: '1 1/2', unit: 'cups', name: 'Flour', note: null }],
    ['Eggs, 2', { quantity: '2', unit: null, name: 'Eggs', note: null }],
    ['Куриное яйцо 2 штуки', { quantity: '2', unit: 'штуки', name: 'Куриное яйцо', note: null }],
    ['Молоко, 1,5 л', { quantity: '1,5', unit: 'л', name: 'Молоко', note: null }],
    ['Сметана — 2-3 ст. л.', { quantity: '2-3', unit: 'ст. л.', name: 'Сметана', note: null }],
    ['Мука 1 000 г', { quantity: null, unit: null, name: 'Мука 1 000 г', note: null }],
    // a unit alone needs a dash, comma or colon before it
    ['Соль, щепотка', { quantity: null, unit: 'щепотка', name: 'Соль', note: null }],
    ['Перец — щепотка', { quantity: null, unit: 'щепотка', name: 'Перец', note: null }],
    ['Cream can', { quantity: null, unit: null, name: 'Cream can', note: null }],
    // what follows the amount stays for the note
    ['Мука 200 г, просеянная', { quantity: '200', unit: 'г', name: 'Мука', note: 'просеянная' }],
    [
      'Сахар — 2 ст. л. (с горкой)',
      { quantity: '2', unit: 'ст. л.', name: 'Сахар', note: 'с горкой' },
    ],
    ['Мука, просеянная, 200 г', { quantity: '200', unit: 'г', name: 'Мука', note: 'просеянная' }],
    [
      'Chicken breast, 1 lb, diced',
      { quantity: '1', unit: 'lb', name: 'Chicken breast', note: 'diced' },
    ],
    ['Молоко, 1,5 л, тёплое', { quantity: '1,5', unit: 'л', name: 'Молоко', note: 'тёплое' }],
    ['Мука 1,5 кг, просеянная', { quantity: '1,5', unit: 'кг', name: 'Мука', note: 'просеянная' }],
    [
      'Мука - 2 стакана - просеянная',
      { quantity: '2', unit: 'стакана', name: 'Мука', note: 'просеянная' },
    ],
    [
      'Соль 1 ч. л. или по вкусу',
      { quantity: '1', unit: 'ч. л.', name: 'Соль', note: 'или по вкусу' },
    ],
    // too unsure to split: the line stays whole
    ['Vitamin B 12', { quantity: null, unit: null, name: 'Vitamin B 12', note: null }],
    ['Сахар 100 г - 150 г', { quantity: null, unit: null, name: 'Сахар 100 г', note: '150 г' }],
    [
      'Мука высшего сорта 1 кг 200 г',
      { quantity: null, unit: null, name: 'Мука высшего сорта 1 кг 200 г', note: null },
    ],
    ['Eggs, 2.', { quantity: null, unit: null, name: 'Eggs', note: '2.' }],
  ])('reads an amount after the name: %s', (line, expected) => {
    expect(parseIngredientLine(line)).toEqual(expected);
  });

  it.each([
    ['г', '200 г муки'],
    ['гр.', '200 гр. муки'],
    ['грамм', '200 грамм муки'],
    ['кг', '1 кг картофеля'],
    ['килограмма', '2 килограмма картофеля'],
    ['мг', '5 мг шафрана'],
    ['мл', '100 мл сливок'],
    ['миллилитров', '100 миллилитров сливок'],
    ['л', '1 л воды'],
    ['литра', '2 литра воды'],
    ['шт', '3 шт яиц'],
    ['шт.', '3 шт. яиц'],
    ['штука', '1 штука лука'],
    ['штуки', '2 штуки лука'],
    ['штук', '5 штук лука'],
    ['ст. л.', '1 ст. л. сахара'],
    ['ст.л.', '1 ст.л. сахара'],
    ['ст. ложки', '2 ст. ложки сахара'],
    ['столовая ложка', '1 столовая ложка сахара'],
    ['столовые ложки', '2 столовые ложки сахара'],
    ['столовых ложек', '5 столовых ложек сахара'],
    ['ч. л.', '1 ч. л. соли'],
    ['ч.л.', '1 ч.л. соли'],
    ['чайная ложка', '1 чайная ложка соли'],
    ['чайные ложки', '2 чайные ложки соли'],
    ['чайных ложек', '5 чайных ложек соли'],
    ['стакан', '1 стакан молока'],
    ['стакана', '2 стакана молока'],
    ['стаканов', '5 стаканов молока'],
    ['щепотка', '1 щепотка соли'],
    ['щепотки', '2 щепотки соли'],
    ['зубчик', '1 зубчик чеснока'],
    ['зубчика', '2 зубчика чеснока'],
    ['зубчиков', '5 зубчиков чеснока'],
    ['пучок', '1 пучок укропа'],
    ['банка', '1 банка фасоли'],
    ['упаковка', '1 упаковка творога'],
    ['упаковки', '2 упаковки творога'],
  ])('reads the Russian unit "%s", before and after the name', (unit, line) => {
    const before = parseIngredientLine(line);
    expect(before.unit?.replace(/\.$/, '')).toBe(unit.replace(/\.$/, ''));
    const quantity = line.split(' ')[0];
    expect(before.quantity).toBe(quantity);
    const after = parseIngredientLine(`${before.name}, ${quantity} ${unit}`);
    expect(after).toMatchObject({ quantity, name: before.name });
    expect(after.unit?.replace(/\.$/, '')).toBe(unit.replace(/\.$/, ''));
  });

  it.each([
    ['Соль по вкусу', { quantity: null, unit: null, name: 'Соль', note: 'по вкусу' }],
    ['Соль — по вкусу', { quantity: null, unit: null, name: 'Соль', note: 'по вкусу' }],
    ['Соль, по вкусу', { quantity: null, unit: null, name: 'Соль', note: 'по вкусу' }],
    ['Salt to taste', { quantity: null, unit: null, name: 'Salt', note: 'to taste' }],
    ['Pepper, to taste', { quantity: null, unit: null, name: 'Pepper', note: 'to taste' }],
  ])('keeps "to taste" in the note: %s', (line, expected) => {
    expect(parseIngredientLine(line)).toEqual(expected);
  });

  // regression: the parser only read an amount at the start of a line, and its
  // unit list missed most Russian forms, so importing eda.rambler.ru's cottage
  // cheese waffles left "Творог" with "250 г" in the note and no quantity or
  // unit (COOK-43). Its JSON-LD `recipeIngredient`, as served:
  const RAMBLER = [
    'Творог, 250 г',
    'Куриное яйцо, 2 штуки',
    'Сахар, 2 столовые ложки',
    'Ванильный сахар, 1 чайная ложка',
    'Соль,  щепотка',
    'Разрыхлитель, 1 чайная ложка',
    'Пшеничная мука, 30 г',
    'Растительное масло, 1 столовая ложка',
  ];
  it('reads amounts written after the name (eda.rambler.ru)', () => {
    expect(RAMBLER.map((line) => parseIngredientLine(line))).toEqual([
      { quantity: '250', unit: 'г', name: 'Творог', note: null },
      { quantity: '2', unit: 'штуки', name: 'Куриное яйцо', note: null },
      { quantity: '2', unit: 'столовые ложки', name: 'Сахар', note: null },
      { quantity: '1', unit: 'чайная ложка', name: 'Ванильный сахар', note: null },
      { quantity: null, unit: 'щепотка', name: 'Соль', note: null },
      { quantity: '1', unit: 'чайная ложка', name: 'Разрыхлитель', note: null },
      { quantity: '30', unit: 'г', name: 'Пшеничная мука', note: null },
      { quantity: '1', unit: 'столовая ложка', name: 'Растительное масло', note: null },
    ]);
  });

  it.each([
    ...RAMBLER,
    'Творог — 250 г',
    'Сахар — 2 ст. л. (с горкой)',
    'Мука 200 г, просеянная',
    'Мука, просеянная, 200 г',
    'Соль — по вкусу',
    'Salt to taste',
    'Мука 1 000 г',
    'Eggs, 2',
    'Chicken breast, 1 lb, diced',
    'Мука 1,5 кг, просеянная',
    'Мука - 2 стакана - просеянная',
    'Соль 1 ч. л. или по вкусу',
    'Сахар 100 г - 150 г',
  ])('never loses text with an amount after the name: %s', (line) => {
    const p = parseIngredientLine(line);
    const joined = [p.quantity, p.unit, p.name, p.note].filter(Boolean).join(' ');
    // Same characters, ignoring spacing, separators and the order they come in.
    const chars = (s: string) => [...s.replace(/[\s,()—:-]/g, '')].sort().join('');
    expect(chars(joined)).toBe(chars(line));
  });

  it('does not read "g" out of a word', () => {
    expect(parseIngredientLine('2 garlic cloves').unit).toBeNull();
  });

  it('keeps a line whole rather than lose it', () => {
    expect(parseIngredientLine('200 g')).toEqual({
      quantity: null,
      unit: null,
      name: '200 g',
      note: null,
    });
  });
});

describe('parseIngredientBlock', () => {
  it('splits lines, drops bullets, blank lines and numbering, and reads sections', () => {
    let n = 0;
    const lines = parseIngredientBlock(
      'For the dough:\n- 500 g flour\n• 1 tsp salt\n\n2) 300 ml water\nFor the filling:\n1 kg potatoes',
      () => `id${++n}`
    );
    expect(lines).toEqual([
      { kind: 'section', id: 'id1', title: 'For the dough' },
      { kind: 'item', id: 'id2', quantity: '500', unit: 'g', name: 'flour', note: null },
      { kind: 'item', id: 'id3', quantity: '1', unit: 'tsp', name: 'salt', note: null },
      { kind: 'item', id: 'id4', quantity: '300', unit: 'ml', name: 'water', note: null },
      { kind: 'section', id: 'id5', title: 'For the filling' },
      { kind: 'item', id: 'id6', quantity: '1', unit: 'kg', name: 'potatoes', note: null },
    ]);
  });
});

describe('parseStepBlock', () => {
  const ids = () => {
    let n = 0;
    return () => `s${++n}`;
  };

  it('splits numbered steps, joining wrapped lines', () => {
    expect(
      parseStepBlock('1. Boil water.\n2. Add pasta and\nstir well.\n3) Drain.', ids()).map((s) =>
        s.kind === 'step' ? s.text : `# ${s.title}`
      )
    ).toEqual(['Boil water.', 'Add pasta and\nstir well.', 'Drain.']);
  });

  it('splits paragraphs when nothing is numbered, and reads sections', () => {
    expect(
      parseStepBlock('Make the sauce:\n\nFry the onion.\n\nAdd tomatoes.', ids()).map((s) =>
        s.kind === 'step' ? s.text : `# ${s.title}`
      )
    ).toEqual(['# Make the sauce', 'Fry the onion.', 'Add tomatoes.']);
  });
});
