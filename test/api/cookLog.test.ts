import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cookLogs, recipes, users } from '@/db/schema';
import { setupTestDb, testDb } from '../db';
import { seedFamily } from './seed';

vi.mock('@/db/client', async () => (await import('../db')).mockDbClient());
const currentUser = vi.hoisted(() => vi.fn());
vi.mock('@/lib/session', () => ({ getCurrentUser: currentUser }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`);
  },
}));

const { addCookLogAction, deleteCookLogAction, updateCookLogAction } =
  await import('@/app/(app)/recipes/cookLogActions');
const { addCookLog, cookStats, listCookLog } = await import('@/lib/cookLog/data');

setupTestDb();

const entry = { cookedOn: '2026-12-01', rating: 4, notes: 'Less salt' };

function signedInAs(id: string | null) {
  currentUser.mockResolvedValue(id ? { id, name: 'Someone', image: null } : null);
}

async function seedRecipe(cookbookId: string, createdBy: string) {
  const [recipe] = await testDb()
    .insert(recipes)
    .values({ cookbookId, createdBy, title: 'Plov' })
    .returning();
  return recipe.id;
}

async function logs() {
  return testDb().select().from(cookLogs);
}

beforeEach(() => {
  currentUser.mockReset();
});

describe('addCookLogAction', () => {
  it.each(['owner', 'editor', 'viewer'] as const)('lets an %s log a cook', async (who) => {
    const family = await seedFamily();
    const recipeId = await seedRecipe(family.cookbookId, family.owner);
    signedInAs(family[who]);
    expect(await addCookLogAction(recipeId, entry)).toEqual({ ok: true });
    expect(await logs()).toMatchObject([{ recipeId, userId: family[who], ...entry }]);
  });

  it('answers a stranger like a missing recipe, writing nothing', async () => {
    const { owner, stranger, cookbookId } = await seedFamily();
    const recipeId = await seedRecipe(cookbookId, owner);
    signedInAs(stranger);
    expect(await addCookLogAction(recipeId, entry)).toEqual(await addCookLogAction('nope', entry));
    expect(await logs()).toEqual([]);
  });

  it('refuses a future date with a field error', async () => {
    const { owner, cookbookId } = await seedFamily();
    const recipeId = await seedRecipe(cookbookId, owner);
    signedInAs(owner);
    const result = await addCookLogAction(recipeId, { ...entry, cookedOn: '2999-01-01' });
    expect(result).toMatchObject({ ok: false, fieldErrors: { cookedOn: 'That’s in the future' } });
  });
});

describe('changing entries', () => {
  async function familyWithViewerLog() {
    const family = await seedFamily();
    const recipeId = await seedRecipe(family.cookbookId, family.owner);
    const log = await addCookLog(testDb(), { recipeId, userId: family.viewer, ...entry });
    return { ...family, recipeId, logId: log.id };
  }

  it('lets you edit your own entry', async () => {
    const { viewer, logId } = await familyWithViewerLog();
    signedInAs(viewer);
    expect(await updateCookLogAction(logId, { ...entry, rating: 5 })).toEqual({ ok: true });
    expect((await logs())[0].rating).toBe(5);
  });

  it.each(['owner', 'editor'] as const)('never lets the %s edit someone else’s', async (who) => {
    const family = await familyWithViewerLog();
    signedInAs(family[who]);
    expect((await updateCookLogAction(family.logId, { ...entry, rating: 1 })).ok).toBe(false);
    expect((await logs())[0].rating).toBe(4);
  });

  it('lets the owner delete anyone’s entry, but not an editor', async () => {
    const family = await familyWithViewerLog();
    signedInAs(family.editor);
    expect((await deleteCookLogAction(family.logId)).ok).toBe(false);
    signedInAs(family.owner);
    expect(await deleteCookLogAction(family.logId)).toEqual({ ok: true });
    expect(await logs()).toEqual([]);
  });

  it('lets you delete your own', async () => {
    const { viewer, logId } = await familyWithViewerLog();
    signedInAs(viewer);
    expect(await deleteCookLogAction(logId)).toEqual({ ok: true });
  });

  it('answers a stranger like a missing entry', async () => {
    const { stranger, logId } = await familyWithViewerLog();
    signedInAs(stranger);
    expect(await deleteCookLogAction(logId)).toEqual(await deleteCookLogAction('nope'));
    expect(await updateCookLogAction(logId, entry)).toEqual(
      await updateCookLogAction('nope', entry)
    );
    expect(await logs()).toHaveLength(1);
  });
});

describe('cook log data', () => {
  it('lists newest first with display names (never emails), marking your own', async () => {
    const { owner, viewer, cookbookId } = await seedFamily();
    const recipeId = await seedRecipe(cookbookId, owner);
    await addCookLog(testDb(), {
      recipeId,
      userId: owner,
      cookedOn: '2026-11-01',
      rating: 3,
      notes: null,
    });
    await addCookLog(testDb(), {
      recipeId,
      userId: viewer,
      cookedOn: '2026-12-01',
      rating: 5,
      notes: 'Great',
    });
    const list = await listCookLog(testDb(), recipeId, viewer);
    expect(list.map((e) => [e.cookName, e.cookedOn, e.mine])).toEqual([
      ['Vera Viewer', '2026-12-01', true],
      ['Olga Owner', '2026-11-01', false],
    ]);
    expect(JSON.stringify(list)).not.toContain('@example.com');
  });

  it('counts cooks, the last day and the average of rated entries only', async () => {
    const { owner, cookbookId } = await seedFamily();
    const recipeId = await seedRecipe(cookbookId, owner);
    for (const [cookedOn, rating] of [
      ['2026-10-01', 4],
      ['2026-12-03', null],
      ['2026-11-15', 5],
    ] as const) {
      await addCookLog(testDb(), { recipeId, userId: owner, cookedOn, rating, notes: null });
    }
    expect((await cookStats(testDb(), [recipeId])).get(recipeId)).toEqual({
      timesCooked: 3,
      lastCookedOn: '2026-12-03',
      averageRating: 4.5,
      ratingCount: 2,
    });
    expect(await cookStats(testDb(), [])).toEqual(new Map());
  });

  it('keeps an entry, nameless, when its cook’s account goes; goes with its recipe', async () => {
    const { owner, viewer, cookbookId } = await seedFamily();
    const recipeId = await seedRecipe(cookbookId, owner);
    await addCookLog(testDb(), { recipeId, userId: viewer, ...entry });
    await testDb().delete(users).where(eq(users.id, viewer));
    expect((await listCookLog(testDb(), recipeId, owner))[0].cookName).toBeNull();
    await testDb().delete(recipes).where(eq(recipes.id, recipeId));
    expect(await logs()).toEqual([]);
  });
});
