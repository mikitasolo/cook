import { and, eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cookbookMembers, cookbooks, cookLogs, photos, recipes } from '@/db/schema';
import type { RecipeInput } from '@/lib/recipes/types';
import { setupTestDb, testDb } from '../db';
import { addMember, seedCookbook, seedFamily, seedUser } from './seed';

vi.mock('@/db/client', async () => (await import('../db')).mockDbClient());
const currentUser = vi.hoisted(() => vi.fn());
vi.mock('@/lib/session', () => ({ getCurrentUser: currentUser }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`);
  },
}));
// The real decision, wrapped so a test can act between the check and the write.
vi.mock('@/lib/access', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/access')>();
  return { ...actual, authorizeCookbook: vi.fn(actual.authorizeCookbook) };
});

const access = await import('@/lib/access');
const { copyRecipeAction } = await import('@/app/(app)/recipes/actions');
const { createRecipe } = await import('@/lib/recipes/data');
const { copyTargets } = await import('@/lib/cookbooks');
const { buildSearchText } = await import('@/lib/recipes/search');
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
    { kind: 'item', id: 'i1', quantity: '1½', unit: null, name: 'beets', note: 'grated' },
  ],
  steps: [{ kind: 'step', id: 't1', text: 'Simmer.' }],
  notes: 'Better the next day',
  sourceUrl: 'https://example.com/borscht',
  tags: ['Soup', 'winter'],
};

function signedInAs(id: string | null) {
  currentUser.mockResolvedValue(id ? { id, name: 'Someone', image: null } : null);
}

async function seedRecipe(cookbookId: string, by: string) {
  return createRecipe(testDb(), cookbookId, by, recipeInputSchema.parse(borscht));
}

async function recipesIn(cookbookId: string) {
  return testDb().select().from(recipes).where(eq(recipes.cookbookId, cookbookId));
}

/** The copy's id from the action's redirect to it. */
async function copiedId(promise: Promise<unknown>): Promise<string> {
  const error = await promise.then(
    () => null,
    (e: Error) => e
  );
  const match = /^REDIRECT \/recipes\/(.+)$/.exec(error?.message ?? '');
  if (!match) throw new Error(`expected a redirect to the copy, got ${String(error)}`);
  return match[1];
}

beforeEach(() => {
  currentUser.mockReset();
  vi.mocked(access.authorizeCookbook).mockClear();
});

describe('copyRecipeAction, source side', () => {
  it.each(['owner', 'editor', 'viewer'] as const)(
    'lets a source %s copy into their own cookbook and opens the copy',
    async (who) => {
      const family = await seedFamily();
      const source = await seedRecipe(family.cookbookId, family.owner);
      const mine = await seedCookbook(family[who], 'Mine');
      signedInAs(family[who]);

      const id = await copiedId(copyRecipeAction(source.id, mine));
      const [copy] = await recipesIn(mine);
      expect(copy.id).toBe(id);
      expect(copy.id).not.toBe(source.id);
      expect(copy.createdBy).toBe(family[who]);
    }
  );

  it('answers a stranger exactly like a missing recipe, and copies nothing', async () => {
    const family = await seedFamily();
    const source = await seedRecipe(family.cookbookId, family.owner);
    const theirs = await seedCookbook(family.stranger, 'Theirs');
    signedInAs(family.stranger);

    const forStranger = await copyRecipeAction(source.id, theirs);
    const forMissing = await copyRecipeAction('nope', theirs);
    expect(forStranger).toEqual(forMissing);
    expect(forStranger.error).toMatch(/isn't available any more/);
    expect(await recipesIn(theirs)).toEqual([]);
  });

  it('sends someone signed out to sign in', async () => {
    const family = await seedFamily();
    const source = await seedRecipe(family.cookbookId, family.owner);
    signedInAs(null);
    await expect(copyRecipeAction(source.id, family.cookbookId)).rejects.toThrow(
      'REDIRECT /sign-in'
    );
  });
});

describe('copyRecipeAction, target side', () => {
  async function seedTarget() {
    const family = await seedFamily();
    const source = await seedRecipe(family.cookbookId, family.owner);
    const tara = await seedUser('Tara Target');
    const target = await seedCookbook(tara, 'Tara’s');
    // The viewer of the source copies; their role in the target varies.
    signedInAs(family.viewer);
    return { family, source, target, copier: family.viewer };
  }

  it('lets the target’s owner copy into it', async () => {
    const { family, source } = await seedTarget();
    const own = await seedCookbook(family.viewer, 'Vera’s');
    await copiedId(copyRecipeAction(source.id, own));
    expect(await recipesIn(own)).toHaveLength(1);
  });

  it('lets an editor of the target copy into it', async () => {
    const { source, target, copier } = await seedTarget();
    await addMember(target, copier, 'editor');
    await copiedId(copyRecipeAction(source.id, target));
    expect(await recipesIn(target)).toHaveLength(1);
  });

  it('refuses a viewer of the target', async () => {
    const { source, target, copier } = await seedTarget();
    await addMember(target, copier, 'viewer');
    const result = await copyRecipeAction(source.id, target);
    expect(result.error).toMatch(/only copy into a cookbook you can add recipes to/);
    expect(await recipesIn(target)).toEqual([]);
  });

  it('answers a target the copier can’t open exactly like a missing one', async () => {
    const { source, target } = await seedTarget();
    const forStranger = await copyRecipeAction(source.id, target);
    const forMissing = await copyRecipeAction(source.id, 'nope');
    expect(forStranger).toEqual(forMissing);
    expect(forStranger.error).toMatch(/That cookbook isn't available any more/);
    expect(await recipesIn(target)).toEqual([]);
  });

  it('refuses copying into the cookbook the recipe is already in', async () => {
    const family = await seedFamily();
    const source = await seedRecipe(family.cookbookId, family.owner);
    signedInAs(family.owner);
    expect((await copyRecipeAction(source.id, family.cookbookId)).error).toMatch(/already in/);
    expect(await recipesIn(family.cookbookId)).toHaveLength(1);
  });

  it('checks the source before the target, so a hidden recipe says nothing about the target', async () => {
    const family = await seedFamily();
    const source = await seedRecipe(family.cookbookId, family.owner);
    signedInAs(family.stranger);
    const result = await copyRecipeAction(source.id, family.cookbookId);
    expect(result.error).toMatch(/This recipe isn't available any more/);
    expect(access.authorizeCookbook).not.toHaveBeenCalled();
  });
});

describe('copyRecipeAction, what is copied', () => {
  it('copies the content into an independent recipe, without photos or the cook log', async () => {
    const family = await seedFamily();
    const source = await seedRecipe(family.cookbookId, family.owner);
    await testDb()
      .insert(photos)
      .values({
        ownerId: family.owner,
        recipeId: source.id,
        storageKey: `uploads/${family.owner}/00000000-0000-4000-8000-000000000000.webp`,
        url: '/api/local-uploads/x.webp',
        width: 10,
        height: 10,
        bytes: 100,
      });
    await testDb()
      .insert(cookLogs)
      .values({ recipeId: source.id, userId: family.owner, cookedOn: '2026-12-01', rating: 5 });
    const mine = await seedCookbook(family.viewer, 'Mine');
    signedInAs(family.viewer);

    const id = await copiedId(copyRecipeAction(source.id, mine));
    const [copy] = await testDb().select().from(recipes).where(eq(recipes.id, id));
    expect(copy).toMatchObject({
      cookbookId: mine,
      title: 'Borscht',
      description: 'Grandma’s',
      servings: 6,
      prepMinutes: 20,
      cookMinutes: 90,
      ingredients: source.ingredients,
      steps: source.steps,
      notes: 'Better the next day',
      sourceUrl: 'https://example.com/borscht',
      tags: ['soup', 'winter'],
      createdBy: family.viewer,
    });
    expect(copy.searchText).toBe(buildSearchText(copy));
    expect(copy.searchText).toContain('beets');
    expect(await testDb().select().from(photos).where(eq(photos.recipeId, id))).toEqual([]);
    expect(await testDb().select().from(cookLogs).where(eq(cookLogs.recipeId, id))).toEqual([]);

    // Independent: deleting the original leaves the copy.
    await testDb().delete(recipes).where(eq(recipes.id, source.id));
    expect(await recipesIn(mine)).toHaveLength(1);
    expect(await testDb().select().from(photos)).toEqual([]);
  });
});

describe('copyRecipeAction, races', () => {
  // regression: a role taken away between the check and the write must not
  // leave a copy behind; the action re-checks after the write in its transaction.
  it('rolls the copy back when the copier loses the target between check and write', async () => {
    const family = await seedFamily();
    const source = await seedRecipe(family.cookbookId, family.owner);
    const target = await seedCookbook(await seedUser('Tara Target'), 'Tara’s');
    await addMember(target, family.viewer, 'editor');
    signedInAs(family.viewer);
    const real = (await vi.importActual<typeof import('@/lib/access')>('@/lib/access'))
      .authorizeCookbook;
    vi.mocked(access.authorizeCookbook).mockImplementationOnce(async (...args) => {
      const answer = await real(...args);
      await testDb()
        .delete(cookbookMembers)
        .where(
          and(eq(cookbookMembers.cookbookId, target), eq(cookbookMembers.userId, family.viewer))
        );
      return answer;
    });

    const result = await copyRecipeAction(source.id, target);
    expect(result.error).toMatch(/That cookbook isn't available any more/);
    expect(await recipesIn(target)).toEqual([]);
  });

  // regression: the source was read once before the transaction, so a recipe
  // deleted, or edited, in between was copied from the stale row.
  it('copies nothing when the source is deleted between check and write', async () => {
    const family = await seedFamily();
    const source = await seedRecipe(family.cookbookId, family.owner);
    const mine = await seedCookbook(family.viewer, 'Mine');
    signedInAs(family.viewer);
    const real = (await vi.importActual<typeof import('@/lib/access')>('@/lib/access'))
      .authorizeCookbook;
    vi.mocked(access.authorizeCookbook).mockImplementationOnce(async (...args) => {
      const answer = await real(...args);
      await testDb().delete(recipes).where(eq(recipes.id, source.id));
      return answer;
    });

    const result = await copyRecipeAction(source.id, mine);
    expect(result.error).toMatch(/This recipe isn't available any more/);
    expect(await recipesIn(mine)).toEqual([]);
  });

  it('copies what the source holds at the write, not at the first check', async () => {
    const family = await seedFamily();
    const source = await seedRecipe(family.cookbookId, family.owner);
    const mine = await seedCookbook(family.viewer, 'Mine');
    signedInAs(family.viewer);
    const real = (await vi.importActual<typeof import('@/lib/access')>('@/lib/access'))
      .authorizeCookbook;
    vi.mocked(access.authorizeCookbook).mockImplementationOnce(async (...args) => {
      const answer = await real(...args);
      await testDb()
        .update(recipes)
        .set({ title: 'Green borscht' })
        .where(eq(recipes.id, source.id));
      return answer;
    });

    await copiedId(copyRecipeAction(source.id, mine));
    const [copy] = await recipesIn(mine);
    expect(copy.title).toBe('Green borscht');
  });

  it('answers a malformed recipe id like a missing recipe', async () => {
    const family = await seedFamily();
    signedInAs(family.owner);
    const result = await copyRecipeAction({} as unknown as string, family.cookbookId);
    expect(result.error).toMatch(/This recipe isn't available any more/);
  });

  it('answers a target deleted between check and write like a missing one', async () => {
    const family = await seedFamily();
    const source = await seedRecipe(family.cookbookId, family.owner);
    const mine = await seedCookbook(family.viewer, 'Mine');
    signedInAs(family.viewer);
    const real = (await vi.importActual<typeof import('@/lib/access')>('@/lib/access'))
      .authorizeCookbook;
    vi.mocked(access.authorizeCookbook).mockImplementationOnce(async (...args) => {
      const answer = await real(...args);
      await testDb().delete(cookbooks).where(eq(cookbooks.id, mine));
      return answer;
    });

    const result = await copyRecipeAction(source.id, mine);
    expect(result.error).toMatch(/That cookbook isn't available any more/);
    expect(await testDb().select().from(recipes)).toHaveLength(1);
  });
});

describe('copyTargets', () => {
  it('lists only other cookbooks the person can add recipes to, their own first', async () => {
    const family = await seedFamily();
    const mine = await seedCookbook(family.viewer, 'Mine');
    const tara = await seedUser('Tara Target');
    const edits = await seedCookbook(tara, 'Edits here');
    const views = await seedCookbook(tara, 'Views here');
    await addMember(edits, family.viewer, 'editor');
    await addMember(views, family.viewer, 'viewer');

    expect(await copyTargets(testDb(), family.viewer, family.cookbookId)).toEqual([
      { id: mine, name: 'Mine', ownerName: null },
      { id: edits, name: 'Edits here', ownerName: 'Tara Target' },
    ]);
    // The source cookbook itself is left out even for its owner.
    expect(await copyTargets(testDb(), family.owner, family.cookbookId)).toEqual([]);
    expect(await copyTargets(testDb(), family.stranger, family.cookbookId)).toEqual([]);
  });
});
