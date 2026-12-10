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
