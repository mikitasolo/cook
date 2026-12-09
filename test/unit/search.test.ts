import { describe, expect, it, vi } from 'vitest';
import { sortRecipes } from '@/lib/recipes/data';
import {
  buildSearchText,
  normalizeForSearch,
  normalizeTag,
  searchWords,
} from '@/lib/recipes/search';
import { recipeInputSchema } from '@/lib/recipes/types';

vi.mock('server-only', () => ({}));

describe('search normalisation', () => {
  it('lowercases, folds ё into е, composes and collapses spaces', () => {
    expect(normalizeForSearch('  Ёлочный   ПИРОГ ')).toBe('елочный пирог');
    expect(normalizeForSearch('Café')).toBe('café');
  });

  it('splits a query into at most 8 words, escaping LIKE wildcards', () => {
    expect(searchWords(' Beets  sour  ')).toEqual(['beets', 'sour']);
    expect(searchWords('100% rye_bread')).toEqual(['100\\%', 'rye\\_bread']);
    expect(searchWords('a b c d e f g h i j')).toHaveLength(8);
    expect(searchWords('   ')).toEqual([]);
  });

  it('builds search text from title, description, tags and ingredient names only', () => {
    expect(
      buildSearchText({
        title: 'Борщ',
        description: 'Бабушкин',
        tags: ['soup'],
        ingredients: [
          { kind: 'section', title: 'Broth' } as never,
          { kind: 'item', name: 'Свёкла' },
        ],
      })
    ).toBe('борщ бабушкин soup свекла');
  });

  it('normalises tags and drops a leading #', () => {
    expect(normalizeTag('#Quick ')).toBe('quick');
  });
});

describe('recipe tags in the schema', () => {
  const base = {
    title: 'Tea',
    description: '',
    servings: '',
    prepMinutes: '',
    cookMinutes: '',
    ingredients: [],
    steps: [],
    notes: '',
    sourceUrl: '',
  };

  it('normalises, dedupes and drops blanks; missing tags mean none', () => {
    expect(
      recipeInputSchema.parse({ ...base, tags: ['Quick', 'quick', ' ', '#Soup'] }).tags
    ).toEqual(['quick', 'soup']);
    expect(recipeInputSchema.parse(base).tags).toEqual([]);
  });

  it('allows at most 10 tags of 30 characters', () => {
    const many = Array.from({ length: 11 }, (_, i) => `t${i}`);
    expect(recipeInputSchema.safeParse({ ...base, tags: many }).success).toBe(false);
    expect(recipeInputSchema.safeParse({ ...base, tags: ['x'.repeat(31)] }).success).toBe(false);
  });
});

describe('sortRecipes', () => {
  const r = (
    title: string,
    created: number,
    lastCookedOn: string | null,
    averageRating: number | null
  ) => ({
    title,
    createdAt: new Date(created),
    stats: { timesCooked: 0, lastCookedOn, averageRating, ratingCount: 0 },
  });
  const list = [r('b', 1, '2026-12-01', 4), r('A', 3, null, null), r('c', 2, '2026-12-05', 5)];

  it.each([
    ['recent', ['A', 'c', 'b']],
    ['name', ['A', 'b', 'c']],
    ['cooked', ['c', 'b', 'A']],
    ['rating', ['c', 'b', 'A']],
  ] as const)('%s', (sort, titles) => {
    expect(sortRecipes(list, sort).map((x) => x.title)).toEqual(titles);
  });
});
