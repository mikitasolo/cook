import { and, eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cookbookMembers, cookbooks, recipeMarks, recipes, users } from '@/db/schema';
import { setupTestDb, testDb } from '../db';
import { addMember, seedFamily, seedCookbook } from './seed';

vi.mock('@/db/client', async () => (await import('../db')).mockDbClient());
const currentUser = vi.hoisted(() => vi.fn());
vi.mock('@/lib/session', () => ({ getCurrentUser: currentUser }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`);
  },
}));
// The real lookup, wrapped so a test can act between the check and the write.
vi.mock('@/lib/recipes/data', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/recipes/data')>();
  return { ...actual, getRecipeForUser: vi.fn(actual.getRecipeForUser) };
});

const data = await import('@/lib/recipes/data');
const { createRecipe, listRecipes, searchRecipes } = data;
const { setRecipeMarkAction } = await import('@/app/(app)/recipes/markActions');
const { markedRecipes, marksOn, setRecipeMark, parseMarkKind } =
  await import('@/lib/recipes/marks');
const { recipeInputSchema } = await import('@/lib/recipes/types');

setupTestDb();

const GONE = { error: "This recipe isn't available any more." };

function signedInAs(id: string | null) {
  currentUser.mockResolvedValue(id ? { id, name: 'Someone', image: null } : null);
}

async function seedRecipe(cookbookId: string, by: string, title = 'Borscht') {
  const recipe = await createRecipe(
    testDb(),
    cookbookId,
    by,
    recipeInputSchema.parse({
      title,
      description: '',
      servings: '',
      prepMinutes: '',
      cookMinutes: '',
      ingredients: [],
      steps: [],
      notes: '',
      sourceUrl: '',
      tags: [],
    })
  );
  return recipe.id;
}

async function markRows(userId?: string) {
  const rows = await testDb().select().from(recipeMarks);
  return rows.filter((row) => !userId || row.userId === userId);
}

async function removeMember(cookbookId: string, userId: string) {
  await testDb()
    .delete(cookbookMembers)
    .where(and(eq(cookbookMembers.cookbookId, cookbookId), eq(cookbookMembers.userId, userId)));
}

beforeEach(() => {
  vi.mocked(data.getRecipeForUser).mockClear();
});

describe('setRecipeMarkAction', () => {
  it.each(['owner', 'editor', 'viewer'] as const)(
    'lets the %s mark and unmark a recipe they can open',
    async (role) => {
      const family = await seedFamily();
      const recipeId = await seedRecipe(family.cookbookId, family.owner);
      signedInAs(family[role]);

      expect(await setRecipeMarkAction(recipeId, 'favorite', true)).toEqual({
        marks: ['favorite'],
      });
      expect(await setRecipeMarkAction(recipeId, 'want', true)).toEqual({
        marks: ['favorite', 'want'],
      });
      // Marking again changes nothing.
      expect(await setRecipeMarkAction(recipeId, 'want', true)).toEqual({
        marks: ['favorite', 'want'],
      });
      expect(await setRecipeMarkAction(recipeId, 'favorite', false)).toEqual({
        marks: ['want'],
      });
      expect((await markRows()).map((row) => [row.userId, row.kind])).toEqual([
        [family[role], 'want'],
      ]);
    }
  );

  it('answers a stranger exactly like a missing recipe, and writes nothing', async () => {
    const { owner, stranger, cookbookId } = await seedFamily();
    const recipeId = await seedRecipe(cookbookId, owner);
    signedInAs(stranger);
    expect(await setRecipeMarkAction(recipeId, 'favorite', true)).toEqual(GONE);
    expect(await setRecipeMarkAction(recipeId, 'favorite', false)).toEqual(GONE);
    expect(await setRecipeMarkAction('no-such-recipe', 'favorite', true)).toEqual(GONE);
    expect(await markRows()).toEqual([]);
  });

  it('refuses an unknown kind or malformed input', async () => {
    const { owner, cookbookId } = await seedFamily();
    const recipeId = await seedRecipe(cookbookId, owner);
    signedInAs(owner);
    expect(await setRecipeMarkAction(recipeId, 'pinned' as never, true)).toEqual(GONE);
    expect(await setRecipeMarkAction(recipeId, 'favorite', 'yes' as never)).toEqual(GONE);
    expect(await setRecipeMarkAction(42 as never, 'favorite', true)).toEqual(GONE);
    expect(await markRows()).toEqual([]);
  });

  it('sends a signed-out caller to sign in', async () => {
    const { owner, cookbookId } = await seedFamily();
    const recipeId = await seedRecipe(cookbookId, owner);
    signedInAs(null);
    await expect(setRecipeMarkAction(recipeId, 'favorite', true)).rejects.toThrow(
      'REDIRECT /sign-in'
    );
  });

  it('refuses a member who lost access, and their old marks stay hidden', async () => {
    const { owner, viewer, cookbookId } = await seedFamily();
    const recipeId = await seedRecipe(cookbookId, owner);
    signedInAs(viewer);
    await setRecipeMarkAction(recipeId, 'favorite', true);
    await removeMember(cookbookId, viewer);
    expect(await setRecipeMarkAction(recipeId, 'want', true)).toEqual(GONE);
    expect(await marksOn(testDb(), viewer, recipeId)).toEqual([]);
  });

  // regression: a check-then-write gap would let a member removed between the
  // access check and the insert keep marking; the insert re-checks access itself.
  it('writes no mark when access is lost between the check and the write', async () => {
    const { owner, viewer, cookbookId } = await seedFamily();
    const recipeId = await seedRecipe(cookbookId, owner);
    signedInAs(viewer);
    const actual = vi.mocked(data.getRecipeForUser).getMockImplementation()!;
    vi.mocked(data.getRecipeForUser).mockImplementationOnce(async (...args) => {
      const found = await actual(...args);
      await removeMember(cookbookId, viewer);
      return found;
    });
    expect(await setRecipeMarkAction(recipeId, 'favorite', true)).toEqual(GONE);
    expect(await markRows()).toEqual([]);
  });
});

describe('setRecipeMark', () => {
  it('inserts nothing for a recipe the person cannot open', async () => {
    const { owner, stranger, cookbookId } = await seedFamily();
    const recipeId = await seedRecipe(cookbookId, owner);
    expect(await setRecipeMark(testDb(), stranger, recipeId, 'want', true)).toBeNull();
    expect(await markRows()).toEqual([]);
  });

  it('refuses a kind outside the CHECK constraint at the database', async () => {
    const { owner, cookbookId } = await seedFamily();
    const recipeId = await seedRecipe(cookbookId, owner);
    await expect(
      testDb()
        .insert(recipeMarks)
        .values({ userId: owner, recipeId, kind: 'pinned' as never })
    ).rejects.toThrow();
  });
});

describe('reading marks', () => {
  it('shows each person only their own marks', async () => {
    const { owner, editor, viewer, cookbookId } = await seedFamily();
    const soup = await seedRecipe(cookbookId, owner, 'Soup');
    const pie = await seedRecipe(cookbookId, owner, 'Pie');
    await setRecipeMark(testDb(), viewer, soup, 'favorite', true);
    await setRecipeMark(testDb(), editor, pie, 'favorite', true);

    expect(await marksOn(testDb(), owner, soup)).toEqual([]);
    expect(await marksOn(testDb(), viewer, soup)).toEqual(['favorite']);
    const titles = async (userId: string) =>
      (await listRecipes(testDb(), cookbookId, { mark: { userId, kind: 'favorite' } })).map(
        (r) => r.title
      );
    expect(await titles(owner)).toEqual([]);
    expect(await titles(viewer)).toEqual(['Soup']);
    expect(await titles(editor)).toEqual(['Pie']);
    expect((await markedRecipes(testDb(), owner, 'favorite')).length).toBe(0);
  });

  it('filters a cookbook by mark together with a tag', async () => {
    const { owner, cookbookId } = await seedFamily();
    const soup = await seedRecipe(cookbookId, owner, 'Soup');
    await seedRecipe(cookbookId, owner, 'Pie');
    await testDb()
      .update(recipes)
      .set({ tags: ['winter'] })
      .where(eq(recipes.id, soup));
    await setRecipeMark(testDb(), owner, soup, 'want', true);
    const list = (tag: string | null) =>
      listRecipes(testDb(), cookbookId, { tag, mark: { userId: owner, kind: 'want' } });
    expect((await list(null)).map((r) => r.title)).toEqual(['Soup']);
    expect((await list('winter')).map((r) => r.title)).toEqual(['Soup']);
    expect(await list('summer')).toEqual([]);
    expect(
      await listRecipes(testDb(), cookbookId, { mark: { userId: owner, kind: 'favorite' } })
    ).toEqual([]);
  });

  it('narrows search to marked recipes, across cookbooks the searcher can open', async () => {
    const { owner, viewer, cookbookId } = await seedFamily();
    const other = await seedCookbook(viewer, 'Mine');
    const soup = await seedRecipe(cookbookId, owner, 'Beet soup');
    const mySoup = await seedRecipe(other, viewer, 'Beet salad');
    await seedRecipe(cookbookId, owner, 'Beet pie');
    await setRecipeMark(testDb(), viewer, soup, 'favorite', true);
    await setRecipeMark(testDb(), viewer, mySoup, 'favorite', true);

    const hits = await searchRecipes(testDb(), viewer, 'beet', { mark: 'favorite' });
    expect(hits.map((h) => h.title).sort()).toEqual(['Beet salad', 'Beet soup']);
    expect(await searchRecipes(testDb(), viewer, 'beet', { mark: 'want' })).toEqual([]);
    expect((await searchRecipes(testDb(), owner, 'beet', { mark: 'favorite' })).length).toBe(0);
  });

  it('lists marked recipes newest mark first, capped', async () => {
    const { owner, cookbookId } = await seedFamily();
    const ids = [];
    for (const title of ['A', 'B', 'C']) ids.push(await seedRecipe(cookbookId, owner, title));
    for (const [i, id] of ids.entries()) {
      await setRecipeMark(testDb(), owner, id, 'want', true);
      await testDb()
        .update(recipeMarks)
        .set({ createdAt: new Date(Date.UTC(2026, 0, i + 1)) })
        .where(eq(recipeMarks.recipeId, id));
    }
    expect((await markedRecipes(testDb(), owner, 'want')).map((h) => h.title)).toEqual([
      'C',
      'B',
      'A',
    ]);
    expect((await markedRecipes(testDb(), owner, 'want', 2)).map((h) => h.title)).toEqual([
      'C',
      'B',
    ]);
  });

  it('hides marks once access is lost and shows them again on rejoining', async () => {
    const { owner, viewer, cookbookId } = await seedFamily();
    const soup = await seedRecipe(cookbookId, owner, 'Soup');
    await setRecipeMark(testDb(), viewer, soup, 'want', true);
    await removeMember(cookbookId, viewer);

    expect(await marksOn(testDb(), viewer, soup)).toEqual([]);
    expect(await markedRecipes(testDb(), viewer, 'want')).toEqual([]);
    expect(await searchRecipes(testDb(), viewer, 'soup', { mark: 'want' })).toEqual([]);
    expect(
      await listRecipes(testDb(), cookbookId, { mark: { userId: viewer, kind: 'want' } })
    ).toEqual([]);

    await addMember(cookbookId, viewer, 'viewer');
    expect(await marksOn(testDb(), viewer, soup)).toEqual(['want']);
  });

  it('goes with the recipe, the cookbook and the account', async () => {
    const { owner, viewer, cookbookId } = await seedFamily();
    const soup = await seedRecipe(cookbookId, owner, 'Soup');
    const pie = await seedRecipe(cookbookId, owner, 'Pie');
    await setRecipeMark(testDb(), viewer, soup, 'want', true);
    await setRecipeMark(testDb(), owner, pie, 'want', true);
    await setRecipeMark(testDb(), viewer, pie, 'favorite', true);

    await testDb().delete(recipes).where(eq(recipes.id, soup));
    expect((await markRows()).length).toBe(2);
    await testDb().delete(users).where(eq(users.id, viewer));
    expect((await markRows()).map((r) => r.userId)).toEqual([owner]);
    await testDb().delete(cookbooks).where(eq(cookbooks.id, cookbookId));
    expect(await markRows()).toEqual([]);
  });

  it('parses a mark filter from a URL parameter', () => {
    expect(parseMarkKind('favorite')).toBe('favorite');
    expect(parseMarkKind('want')).toBe('want');
    expect(parseMarkKind('pinned')).toBeNull();
    expect(parseMarkKind(['want'])).toBeNull();
    expect(parseMarkKind(undefined)).toBeNull();
  });
});
