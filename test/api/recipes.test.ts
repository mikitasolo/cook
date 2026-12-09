import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cookbooks, recipes, users } from '@/db/schema';
import type { RecipeInput } from '@/lib/recipes/types';
import { setupTestDb, testDb } from '../db';
import { seedCookbook, seedFamily } from './seed';

vi.mock('@/db/client', async () => (await import('../db')).mockDbClient());
const currentUser = vi.hoisted(() => vi.fn());
vi.mock('@/lib/session', () => ({ getCurrentUser: currentUser }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`);
  },
}));

const { createRecipeAction, deleteRecipeAction, updateRecipeAction } =
  await import('@/app/(app)/recipes/actions');
const { createRecipe, getRecipeForUser, listRecipes, recipeCounts } =
  await import('@/lib/recipes/data');
const { recipeInputSchema } = await import('@/lib/recipes/types');

setupTestDb();

const borscht: RecipeInput = {
  title: 'Borscht',
  description: 'Grandma’s',
  servings: '6',
  prepMinutes: '20',
  cookMinutes: '90',
  ingredients: [
    { kind: 'section', id: 's1', title: 'Soup' },
    { kind: 'item', id: 'i1', quantity: '3', unit: null, name: 'beets', note: 'grated' },
    { kind: 'item', id: 'i2', quantity: '1', unit: 'l', name: 'stock', note: null },
  ],
  steps: [{ kind: 'step', id: 't1', text: 'Simmer.' }],
  notes: '',
  sourceUrl: '',
};

function signedInAs(id: string | null) {
  currentUser.mockResolvedValue(id ? { id, name: 'Someone', image: null } : null);
}

async function seedRecipe(cookbookId: string, by: string, title = 'Borscht') {
  return createRecipe(testDb(), cookbookId, by, recipeInputSchema.parse({ ...borscht, title }));
}

async function titleOf(recipeId: string) {
  const [row] = await testDb().select().from(recipes).where(eq(recipes.id, recipeId));
  return row?.title;
}

beforeEach(() => {
  currentUser.mockReset();
});

describe('createRecipeAction', () => {
  it.each(['owner', 'editor'] as const)('lets an %s add a recipe and opens it', async (who) => {
    const family = await seedFamily();
    signedInAs(family[who]);
    await expect(createRecipeAction(family.cookbookId, borscht)).rejects.toThrow(
      /^REDIRECT \/recipes\//
    );
    const [saved] = await testDb().select().from(recipes);
    expect(saved).toMatchObject({
      cookbookId: family.cookbookId,
      title: 'Borscht',
      servings: 6,
      createdBy: family[who],
      notes: null,
    });
    expect(saved.ingredients).toHaveLength(3);
  });

  it('refuses a viewer, and answers a stranger like a missing cookbook', async () => {
    const { viewer, stranger, cookbookId } = await seedFamily();
    signedInAs(viewer);
    expect((await createRecipeAction(cookbookId, borscht)).error).toMatch(
      /Only the owner and editors/
    );
    signedInAs(stranger);
    const forStranger = await createRecipeAction(cookbookId, borscht);
    const forMissing = await createRecipeAction('nope', borscht);
    expect(forStranger).toEqual(forMissing);
    expect(await testDb().select().from(recipes)).toEqual([]);
  });

  it('answers field errors for bad input and saves nothing', async () => {
    const { owner, cookbookId } = await seedFamily();
    signedInAs(owner);
    const result = await createRecipeAction(cookbookId, {
      ...borscht,
      title: '',
      servings: 'lots',
    });
    expect(result.fieldErrors).toMatchObject({
      title: expect.any(String),
      servings: expect.any(String),
    });
    expect(await testDb().select().from(recipes)).toEqual([]);
  });
});

describe('updateRecipeAction', () => {
  it.each(['owner', 'editor'] as const)('lets an %s save changes', async (who) => {
    const family = await seedFamily();
    const recipe = await seedRecipe(family.cookbookId, family.owner);
    signedInAs(family[who]);
    await expect(
      updateRecipeAction(recipe.id, { ...borscht, title: 'Green borscht' })
    ).rejects.toThrow(`REDIRECT /recipes/${recipe.id}`);
    expect(await titleOf(recipe.id)).toBe('Green borscht');
  });

  it.each(['viewer', 'stranger'] as const)('never lets a %s change it', async (who) => {
    const family = await seedFamily();
    const recipe = await seedRecipe(family.cookbookId, family.owner);
    signedInAs(family[who]);
    expect((await updateRecipeAction(recipe.id, { ...borscht, title: 'Mine' })).error).toBeTruthy();
    expect(await titleOf(recipe.id)).toBe('Borscht');
  });
});

describe('deleteRecipeAction', () => {
  it('lets an editor delete, back to the cookbook', async () => {
    const family = await seedFamily();
    const recipe = await seedRecipe(family.cookbookId, family.owner);
    signedInAs(family.editor);
    await expect(deleteRecipeAction(recipe.id)).rejects.toThrow(
      `REDIRECT /cookbooks/${family.cookbookId}`
    );
    expect(await titleOf(recipe.id)).toBeUndefined();
  });

  it.each(['viewer', 'stranger'] as const)('never lets a %s delete', async (who) => {
    const family = await seedFamily();
    const recipe = await seedRecipe(family.cookbookId, family.owner);
    signedInAs(family[who]);
    expect((await deleteRecipeAction(recipe.id)).error).toBeTruthy();
    expect(await titleOf(recipe.id)).toBe('Borscht');
  });

  it('sends a signed-out visitor to sign in', async () => {
    signedInAs(null);
    await expect(deleteRecipeAction('x')).rejects.toThrow('REDIRECT /sign-in');
  });
});

describe('recipe data', () => {
  it('lists a cookbook’s recipes newest first, counting ingredients but not sections', async () => {
    const { owner, cookbookId } = await seedFamily();
    await seedRecipe(cookbookId, owner, 'First');
    await new Promise((r) => setTimeout(r, 5));
    await seedRecipe(cookbookId, owner, 'Second');
    const list = await listRecipes(testDb(), cookbookId);
    expect(list.map((r) => r.title)).toEqual(['Second', 'First']);
    expect(list[0].ingredientCount).toBe(2);
  });

  it('counts recipes per cookbook, only for the cookbooks asked about', async () => {
    const { owner, cookbookId } = await seedFamily();
    const other = await seedCookbook(owner, 'Other');
    await seedRecipe(cookbookId, owner);
    await seedRecipe(cookbookId, owner);
    await seedRecipe(other, owner);
    const counts = await recipeCounts(testDb(), [cookbookId]);
    expect([...counts]).toEqual([[cookbookId, 2]]);
    expect(await recipeCounts(testDb(), [])).toEqual(new Map());
  });

  it('opens a recipe only for people who can open its cookbook', async () => {
    const { owner, viewer, stranger, cookbookId } = await seedFamily();
    const recipe = await seedRecipe(cookbookId, owner);
    expect((await getRecipeForUser(testDb(), viewer, recipe.id))?.access.role).toBe('viewer');
    expect(await getRecipeForUser(testDb(), stranger, recipe.id)).toBeNull();
    expect(await getRecipeForUser(testDb(), owner, 'nope')).toBeNull();
  });

  it('goes with its cookbook, and outlives its author’s account', async () => {
    const { owner, editor, cookbookId } = await seedFamily();
    const byEditor = await seedRecipe(cookbookId, editor);
    await testDb().delete(users).where(eq(users.id, editor));
    const [kept] = await testDb().select().from(recipes).where(eq(recipes.id, byEditor.id));
    expect(kept.createdBy).toBeNull();

    await testDb().delete(cookbooks).where(eq(cookbooks.id, cookbookId));
    expect(await testDb().select().from(recipes)).toEqual([]);
    expect(owner).toBeTruthy();
  });
});
