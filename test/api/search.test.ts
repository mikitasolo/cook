import { describe, expect, it } from 'vitest';
import { createRecipe, cookbookTags, listRecipes, searchRecipes } from '@/lib/recipes/data';
import { recipeInputSchema } from '@/lib/recipes/types';
import { setupTestDb, testDb } from '../db';
import { seedCookbook, seedFamily } from './seed';

setupTestDb();

function recipe(title: string, extra: Record<string, unknown> = {}) {
  return recipeInputSchema.parse({
    title,
    description: '',
    servings: '',
    prepMinutes: '',
    cookMinutes: '',
    ingredients: [],
    steps: [],
    notes: '',
    sourceUrl: '',
    ...extra,
  });
}

const beets = { kind: 'item', id: 'i', quantity: '3', unit: null, name: 'Свёкла', note: null };

describe('searchRecipes', () => {
  it('finds by title, ingredient (ё or е) and tag, all words must match, title hits first', async () => {
    const { owner, viewer, cookbookId } = await seedFamily();
    await createRecipe(testDb(), cookbookId, owner, recipe('Винегрет', { ingredients: [beets] }));
    await createRecipe(
      testDb(),
      cookbookId,
      owner,
      recipe('Свекольник', { tags: ['soup', 'summer'] })
    );
    await createRecipe(testDb(), cookbookId, owner, recipe('Pancakes', { tags: ['quick'] }));

    const titles = async (q: string) =>
      (await searchRecipes(testDb(), viewer, q)).map((h) => h.title);
    expect(await titles('свек')).toEqual(['Свекольник', 'Винегрет']); // title hit first
    expect(await titles('СВЁКЛ')).toEqual(['Винегрет']); // ё folds to е: matches the ingredient
    expect(await titles('soup summer')).toEqual(['Свекольник']);
    expect(await titles('soup winter')).toEqual([]);
    expect(await titles('quick')).toEqual(['Pancakes']);
    expect((await searchRecipes(testDb(), viewer, 'pancakes'))[0]).toMatchObject({
      cookbookId,
      cookbookName: 'Family',
    });
  });

  it('never finds anything in a cookbook the searcher can’t open', async () => {
    const { owner, stranger, cookbookId } = await seedFamily();
    await createRecipe(testDb(), cookbookId, owner, recipe('Secret plov'));
    const own = await seedCookbook(stranger, 'Mine');
    await createRecipe(testDb(), own, stranger, recipe('My plov'));
    expect((await searchRecipes(testDb(), stranger, 'plov')).map((h) => h.title)).toEqual([
      'My plov',
    ]);
  });

  it('treats % and _ literally, and ignores an empty query', async () => {
    const { owner, cookbookId } = await seedFamily();
    await createRecipe(testDb(), cookbookId, owner, recipe('100% rye bread'));
    await createRecipe(testDb(), cookbookId, owner, recipe('Rye crackers'));
    expect((await searchRecipes(testDb(), owner, '100%')).map((h) => h.title)).toEqual([
      '100% rye bread',
    ]);
    // A lone % is a literal percent sign, not "everything".
    expect((await searchRecipes(testDb(), owner, '%')).map((h) => h.title)).toEqual([
      '100% rye bread',
    ]);
    expect(await searchRecipes(testDb(), owner, '   ')).toEqual([]);
  });

  it('keeps search text current when a recipe is edited', async () => {
    const { owner, cookbookId } = await seedFamily();
    const created = await createRecipe(testDb(), cookbookId, owner, recipe('Soup'));
    const { updateRecipe } = await import('@/lib/recipes/data');
    await updateRecipe(testDb(), created.id, recipe('Stew'));
    expect(await searchRecipes(testDb(), owner, 'soup')).toEqual([]);
    expect((await searchRecipes(testDb(), owner, 'stew')).map((h) => h.title)).toEqual(['Stew']);
  });
});

describe('tags in a cookbook', () => {
  it('filters by tag and lists tags most used first', async () => {
    const { owner, cookbookId } = await seedFamily();
    await createRecipe(testDb(), cookbookId, owner, recipe('A', { tags: ['soup', 'quick'] }));
    await createRecipe(testDb(), cookbookId, owner, recipe('B', { tags: ['soup'] }));
    await createRecipe(testDb(), cookbookId, owner, recipe('C'));
    expect(await cookbookTags(testDb(), cookbookId)).toEqual(['soup', 'quick']);
    expect(
      (await listRecipes(testDb(), cookbookId, { tag: 'Soup', sort: 'name' })).map((r) => r.title)
    ).toEqual(['A', 'B']);
    expect(await listRecipes(testDb(), cookbookId, { tag: 'nothing' })).toEqual([]);
  });
});
