import { describe, expect, it } from 'vitest';
import { formatAmount, formatMinutes, sourceHost, totalMinutes } from '@/lib/recipes/format';
import { fieldErrors, recipeInputSchema, type RecipeInput } from '@/lib/recipes/types';
import { plural } from '@/lib/plural';

const base: RecipeInput = {
  title: 'Borscht',
  description: '',
  servings: '',
  prepMinutes: '',
  cookMinutes: '',
  ingredients: [],
  steps: [],
  notes: '',
  sourceUrl: '',
};

describe('recipeInputSchema', () => {
  it('normalises: trims text, empty optional fields become null, numbers parse', () => {
    const data = recipeInputSchema.parse({
      ...base,
      title: '  Borscht   with pears ',
      servings: ' 4 ',
      cookMinutes: 90,
      ingredients: [{ kind: 'item', id: 'a', quantity: '', unit: ' ', name: ' beets ', note: '' }],
      steps: [{ kind: 'step', id: 'b', text: '  Boil.\nThen simmer.  ' }],
    });
    expect(data).toMatchObject({
      title: 'Borscht with pears',
      description: null,
      servings: 4,
      prepMinutes: null,
      cookMinutes: 90,
      notes: null,
      sourceUrl: null,
      ingredients: [
        { kind: 'item', id: 'a', quantity: null, unit: null, name: 'beets', note: null },
      ],
      steps: [{ kind: 'step', id: 'b', text: 'Boil.\nThen simmer.' }],
    });
  });

  it('reports each problem at its field', () => {
    const result = recipeInputSchema.safeParse({
      ...base,
      title: ' ',
      servings: '0',
      prepMinutes: '1.5',
      sourceUrl: 'javascript:alert(1)',
      ingredients: [{ kind: 'item', id: 'a', quantity: '1', unit: null, name: '', note: null }],
      steps: [{ kind: 'step', id: 'b', text: '   ' }],
    });
    expect(result.success).toBe(false);
    expect(fieldErrors(result.error!)).toMatchObject({
      title: 'Give the recipe a name',
      servings: 'At least 1',
      prepMinutes: 'Use a whole number',
      sourceUrl: 'Paste a web address starting with https://',
      'ingredients.0.name': 'Every ingredient needs a name',
      'steps.0.text': 'A step can’t be empty',
    });
  });

  it('accepts http(s) sources only', () => {
    expect(recipeInputSchema.parse({ ...base, sourceUrl: 'https://example.com/r' }).sourceUrl).toBe(
      'https://example.com/r'
    );
    expect(recipeInputSchema.safeParse({ ...base, sourceUrl: 'ftp://x' }).success).toBe(false);
  });
});

describe('format', () => {
  it.each([
    [45, '45 min'],
    [60, '1 h'],
    [75, '1 h 15 min'],
  ])('formatMinutes(%i) = %s', (m, s) => expect(formatMinutes(m)).toBe(s));

  it('totals what is known', () => {
    expect(totalMinutes(null, null)).toBeNull();
    expect(totalMinutes(15, null)).toBe(15);
    expect(totalMinutes(15, 30)).toBe(45);
  });

  it('formats amounts and source hosts', () => {
    expect(formatAmount({ quantity: '200', unit: 'g' })).toBe('200 g');
    expect(formatAmount({ quantity: null, unit: null })).toBe('');
    expect(sourceHost('https://www.bbcgoodfood.com/recipes/x')).toBe('bbcgoodfood.com');
    expect(sourceHost('not a url')).toBe('not a url');
  });

  it('pluralises', () => {
    expect(plural(1, 'recipe')).toBe('1 recipe');
    expect(plural(0, 'recipe')).toBe('0 recipes');
    expect(plural(3, 'serving')).toBe('3 servings');
  });
});
