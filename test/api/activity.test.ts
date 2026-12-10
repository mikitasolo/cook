import { eq } from 'drizzle-orm';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cookbooks, cookLogs, recipes, users } from '@/db/schema';
import { deleteCookbook } from '@/lib/cookbooks';
import { removeMember } from '@/lib/members';
import { setupTestDb, testDb } from '../db';
import { seedCookbook, seedFamily, seedUser } from './seed';

const staleAccess = vi.hoisted(() => ({ value: false }));
vi.mock('@/lib/access', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/lib/access')>();
  return {
    ...real,
    authorizeCookbook: (async (...args) =>
      staleAccess.value
        ? { ok: true, access: { cookbook: {}, role: 'viewer' } }
        : real.authorizeCookbook(...args)) as typeof real.authorizeCookbook,
  };
});
const { getCookbookActivity } = await import('@/lib/activity/data');

setupTestDb();
afterEach(() => {
  staleAccess.value = false;
});

const at = (minute: number) => new Date(Date.UTC(2026, 11, 1, 12, minute));

async function seedRecipe(
  cookbookId: string,
  createdBy: string | null,
  title: string,
  minute: number
) {
  const [recipe] = await testDb()
    .insert(recipes)
    .values({ cookbookId, createdBy, title, createdAt: at(minute) })
    .returning();
  return recipe.id;
}

async function seedCook(
  recipeId: string,
  userId: string | null,
  minute: number,
  rating: number | null
) {
  await testDb()
    .insert(cookLogs)
    .values({
      recipeId,
      userId,
      cookedOn: '2026-11-30',
      rating,
      notes: 'Secret note',
      createdAt: at(minute),
    });
}

/** A family cookbook with a recipe, a cook and members, all in a known order. */
async function seedActivity() {
  const family = await seedFamily();
  const borscht = await seedRecipe(family.cookbookId, family.owner, 'Borscht', 10);
  await seedCook(borscht, family.viewer, 20, 4);
  return { ...family, borscht };
}

describe('getCookbookActivity', () => {
  it.each(['owner', 'editor', 'viewer'] as const)(
    'answers the %s the feed, newest first, by display name',
    async (who) => {
      const family = await seedActivity();
      const activity = await getCookbookActivity(testDb(), family[who], family.cookbookId);
      expect(activity?.shared).toBe(true);
      const [added, cooked] = activity!.items.filter((i) => i.kind !== 'joined');
      expect(cooked).toMatchObject({
        kind: 'cooked',
        actorName: 'Vera Viewer',
        mine: who === 'viewer',
        recipeId: family.borscht,
        recipeTitle: 'Borscht',
        cookedOn: '2026-11-30',
        rating: 4,
      });
      expect(added).toMatchObject({
        kind: 'recipeAdded',
        actorName: 'Olga Owner',
        mine: who === 'owner',
        recipeTitle: 'Borscht',
      });
      // Members joined at seed time (now), after the fixed 2026-12-01 rows.
      expect(activity!.items.slice(0, 2).map((i) => i.kind)).toEqual(['joined', 'joined']);
      expect(
        activity!.items
          .filter((i) => i.kind === 'joined')
          .map((i) => i.actorName)
          .sort()
      ).toEqual(['Eddie Editor', 'Vera Viewer']);
    }
  );

  it('answers a stranger and a missing cookbook the same: nothing', async () => {
    const { owner, stranger, cookbookId } = await seedActivity();
    expect(await getCookbookActivity(testDb(), stranger, cookbookId)).toBeNull();
    expect(await getCookbookActivity(testDb(), owner, 'no-such-cookbook')).toBeNull();
  });

  it('never carries an email or a log note', async () => {
    const { viewer, cookbookId } = await seedActivity();
    const json = JSON.stringify(await getCookbookActivity(testDb(), viewer, cookbookId));
    expect(json).not.toContain('@example.com');
    expect(json).not.toContain('Secret note');
  });

  it('only reads its own cookbook', async () => {
    const { owner, cookbookId } = await seedActivity();
    const other = await seedCookbook(owner, 'Other');
    await seedRecipe(other, owner, 'Elsewhere', 50);
    const activity = await getCookbookActivity(testDb(), owner, cookbookId);
    expect(JSON.stringify(activity)).not.toContain('Elsewhere');
  });

  it('has no feed for a cookbook nobody else is in', async () => {
    const owner = await seedUser('Solo');
    const cookbookId = await seedCookbook(owner, 'Mine');
    await seedRecipe(cookbookId, owner, 'Toast', 1);
    const activity = await getCookbookActivity(testDb(), owner, cookbookId);
    expect(activity).toEqual({ shared: false, items: [] });
  });

  it('places a cook by the day it was cooked, not the day it was logged', async () => {
    const { owner, borscht, cookbookId } = await seedActivity();
    // Logged last (minute 40) but cooked on 30 Nov: below a recipe added 1 Dec.
    await seedRecipe(cookbookId, owner, 'Plov', 30);
    await seedCook(borscht, owner, 40, null);
    const items = (await getCookbookActivity(testDb(), owner, cookbookId))!.items.filter(
      (i) => i.kind !== 'joined'
    );
    expect(
      items.map((i) => (i.kind === 'cooked' ? `cooked ${i.at.getUTCMinutes()}` : i.recipeTitle))
    ).toEqual(['Plov', 'Borscht', 'cooked 40', 'cooked 20']);
  });

  it('caps the feed at the limit, newest first', async () => {
    const { owner, cookbookId } = await seedActivity();
    for (let i = 0; i < 5; i++) await seedRecipe(cookbookId, owner, `Dish ${i}`, 30 + i);
    const activity = await getCookbookActivity(testDb(), owner, cookbookId, 3);
    expect(activity!.items).toHaveLength(3);
    const times = activity!.items.map((i) => i.at.getTime());
    expect(times).toEqual([...times].sort((a, b) => b - a));
  });

  it('a removed member loses the feed; their join drops out, their recipes stay', async () => {
    const { owner, editor, cookbookId } = await seedActivity();
    await seedRecipe(cookbookId, editor, 'Plov', 30);
    await removeMember(testDb(), cookbookId, editor);
    expect(await getCookbookActivity(testDb(), editor, cookbookId)).toBeNull();
    const items = (await getCookbookActivity(testDb(), owner, cookbookId))!.items;
    expect(items.some((i) => i.kind === 'joined' && i.actorName === 'Eddie Editor')).toBe(false);
    expect(items.some((i) => i.kind === 'recipeAdded' && i.recipeTitle === 'Plov')).toBe(true);
  });

  it('deleted recipes and their cooks drop out with them', async () => {
    const { owner, borscht, cookbookId } = await seedActivity();
    await testDb().delete(recipes).where(eq(recipes.id, borscht));
    const items = (await getCookbookActivity(testDb(), owner, cookbookId))!.items;
    expect(items.every((i) => i.kind === 'joined')).toBe(true);
  });

  it('names someone whose account is gone as nobody, not as a stale name', async () => {
    const { owner, viewer, cookbookId } = await seedActivity();
    await testDb().delete(users).where(eq(users.id, viewer));
    const cooked = (await getCookbookActivity(testDb(), owner, cookbookId))!.items.find(
      (i) => i.kind === 'cooked'
    );
    expect(cooked).toMatchObject({ actorName: null, mine: false });
  });

  it('a deleted cookbook answers nothing', async () => {
    const { owner, cookbookId } = await seedActivity();
    await deleteCookbook(testDb(), cookbookId);
    expect(await getCookbookActivity(testDb(), owner, cookbookId)).toBeNull();
    expect(await testDb().select().from(cookbooks)).toHaveLength(0);
  });

  it('re-checks access inside the query: a stale "yes" up front still reads nothing', async () => {
    // regression guard for the check-then-read race: someone removed between
    // authorizeCookbook and the feed reads must get nothing. Simulated by an
    // up-front check that wrongly answers "ok" for a stranger.
    const { stranger, cookbookId } = await seedActivity();
    staleAccess.value = true;
    expect(await getCookbookActivity(testDb(), stranger, cookbookId)).toBeNull();
  });
});
