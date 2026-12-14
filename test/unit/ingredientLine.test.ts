import { describe, expect, it } from 'vitest';
import { composeIngredient, editIngredientLine } from '@/lib/recipes/ingredientLine';

const item = (name: string, quantity = '', unit = '', note = '') => ({
  quantity,
  unit,
  name,
  note,
});

const STORED = [
  item('sugar', '2', 'tbsp', 'sifted'),
  item('творог', '250', 'г'),
  item('Куриное яйцо', '2', 'штуки'),
  item('Соль', '', 'щепотка'),
  item('salt'),
  item('salt, pepper'),
  item('salt, pepper', '1', 'tsp'),
  item('salt, pepper', '', '', 'to taste'),
  item('соль, перец', '1', 'ч. л.', 'по вкусу'),
  item('flour', '1 1/2', 'cups', 'sifted, then measured'),
  item('мука', '1,5', 'стакана', 'просеянная'),
  item('butter', '', '', 'soft'),
  item('oil, olive', '2', 'ст. л.'),
];

describe('ingredient line round trip', () => {
  it.each(STORED.map((s) => [composeIngredient(s), s] as const))(
    'keeps %s unchanged when the line is edited without changing it',
    (text, stored) => {
      expect(editIngredientLine(text, stored)).toEqual(stored);
    }
  );

  // regression: a name holding a comma was re-parsed into name "salt" and note "pepper" on any edit
  it('keeps "salt, pepper" whole', () => {
    expect(editIngredientLine('salt, pepper', item('salt, pepper'))).toEqual(item('salt, pepper'));
  });

  it('keeps a comma name when the amount or note around it changes', () => {
    const stored = item('salt, pepper');
    expect(editIngredientLine('2 tsp salt, pepper', stored)).toEqual(
      item('salt, pepper', '2', 'tsp')
    );
    expect(editIngredientLine('salt, pepper, fresh', stored)).toEqual(
      item('salt, pepper', '', '', 'fresh')
    );
  });

  it('parses afresh once the name is edited', () => {
    expect(editIngredientLine('salt, peppers', item('salt, pepper'))).toEqual(
      item('salt', '', '', 'peppers')
    );
  });

  it('never loses text', () => {
    const p = editIngredientLine('3 g salt, pepper, black', item('salt, pepper'));
    expect(composeIngredient(p)).toBe('3 g salt, pepper, black');
  });
});
