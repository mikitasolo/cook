import { and, eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { cookbookMembers, cookbooks, cookbookVisits, cookLogs, recipes, users } from '@/db/schema';
import { markCookbookSeen, markCookbookSeenOnRead, unreadCookbookIds } from '@/lib/activity/unread';
import { deleteCookbook } from '@/lib/cookbooks';
import { removeMember } from '@/lib/members';
import { BACKGROUND_SAVE_HEADER } from '@/lib/offline/constants';
import { getRecipeForUser } from '@/lib/recipes/data';
import { setupTestDb, testDb } from '../db';
import { addMember, seedCookbook, seedFamily, seedUser } from './seed';

setupTestDb();

/** A moment `minutes` from now: after everyone in `seedFamily` joined. */
const later = (minutes: number) => new Date(Date.now() + minutes * 60_000);

async function addRecipe(cookbookId: string, createdBy: string | null, minutes: number) {
  const [recipe] = await testDb()
    .insert(recipes)
    .values({ cookbookId, createdBy, title: 'Borscht', createdAt: later(minutes) })
    .returning();
  return recipe.id;
}

async function logCook(recipeId: string, userId: string | null, minutes: number) {
  await testDb()
    .insert(cookLogs)
    .values({ recipeId, userId, cookedOn: '2026-12-01', createdAt: later(minutes) });
}

/** Sets when `userId` last opened the cookbook, as `markCookbookSeen` would have. */
async function seenAt(cookbookId: string, userId: string, minutes: number) {
  await testDb()
    .insert(cookbookVisits)
    .values({ cookbookId, userId, seenAt: later(minutes) })
    .onConflictDoUpdate({
      target: [cookbookVisits.cookbookId, cookbookVisits.userId],
      set: { seenAt: later(minutes) },
    });
}

async function visitOf(cookbookId: string, userId: string) {
  const [row] = await testDb()
    .select()
    .from(cookbookVisits)
    .where(and(eq(cookbookVisits.cookbookId, cookbookId), eq(cookbookVisits.userId, userId)));
  return row;
}

const unread = async (userId: string, cookbookId: string) =>
  (await unreadCookbookIds(testDb(), userId, [cookbookId])).has(cookbookId);

describe('unreadCookbookIds', () => {
  it.each(['owner', 'editor', 'viewer'] as const)(
    'shows the %s a dot for a recipe someone else added since they last looked',
    async (who) => {
      const family = await seedFamily();
      await seenAt(family.cookbookId, family[who], 1);
      const by = who === 'editor' ? family.owner : family.editor;
      await addRecipe(family.cookbookId, by, 2);
      expect(await unread(family[who], family.cookbookId)).toBe(true);
    }
  );

  it('never shows a stranger a dot, however busy the cookbook', async () => {
    const family = await seedFamily();
    await addRecipe(family.cookbookId, family.owner, 2);
    expect(await unread(family.stranger, family.cookbookId)).toBe(false);
    // Not even with a visit row left over from somewhere.
    await seenAt(family.cookbookId, family.stranger, -60);
    expect(await unread(family.stranger, family.cookbookId)).toBe(false);
  });

  it('answers nothing for a missing cookbook', async () => {
    const family = await seedFamily();
    expect(await unreadCookbookIds(testDb(), family.owner, ['missing'])).toEqual(new Set());
    expect(await unreadCookbookIds(testDb(), family.owner, [])).toEqual(new Set());
  });

  it('your own recipes, cooks and joining never make a dot', async () => {
    const family = await seedFamily();
    // A member who has never opened it isn't told about their own arrival.
    expect(await unread(family.viewer, family.cookbookId)).toBe(false);
    await seenAt(family.cookbookId, family.editor, 1);
    const recipe = await addRecipe(family.cookbookId, family.editor, 2);
    await logCook(recipe, family.editor, 3);
    expect(await unread(family.editor, family.cookbookId)).toBe(false);
  });

  it('a cook logged by someone else makes a dot', async () => {
    const family = await seedFamily();
    const recipe = await addRecipe(family.cookbookId, family.owner, 1);
    await seenAt(family.cookbookId, family.owner, 2);
    expect(await unread(family.owner, family.cookbookId)).toBe(false);
    await logCook(recipe, family.viewer, 3);
    expect(await unread(family.owner, family.cookbookId)).toBe(true);
  });

  it('someone joining makes a dot for those already in', async () => {
    const family = await seedFamily();
    await seenAt(family.cookbookId, family.owner, 1);
    expect(await unread(family.owner, family.cookbookId)).toBe(false);
    const newcomer = await seedUser('Nina Newcomer');
    await testDb()
      .insert(cookbookMembers)
      .values({
        cookbookId: family.cookbookId,
        userId: newcomer,
        role: 'viewer',
        createdAt: later(2),
      });
    expect(await unread(family.owner, family.cookbookId)).toBe(true);
  });

  it('what happened before you last looked is not news', async () => {
    const family = await seedFamily();
    await addRecipe(family.cookbookId, family.owner, 1);
    await seenAt(family.cookbookId, family.viewer, 2);
    expect(await unread(family.viewer, family.cookbookId)).toBe(false);
  });

  it('a member who never opened it sees only what came after they joined', async () => {
    const owner = await seedUser('Olga Owner');
    const viewer = await seedUser('Vera Viewer');
    const cookbookId = await seedCookbook(owner);
    await addRecipe(cookbookId, owner, -5);
    await addMember(cookbookId, viewer, 'viewer');
    expect(await unread(viewer, cookbookId)).toBe(false);
    await addRecipe(cookbookId, owner, 1);
    expect(await unread(viewer, cookbookId)).toBe(true);
  });

  it("a recipe whose author's account is gone still counts as someone else's", async () => {
    const family = await seedFamily();
    await seenAt(family.cookbookId, family.owner, 1);
    await addRecipe(family.cookbookId, null, 2);
    expect(await unread(family.owner, family.cookbookId)).toBe(true);
  });

  it('only reads the cookbooks asked about, each on its own', async () => {
    const family = await seedFamily();
    const quiet = await seedCookbook(family.owner, 'Quiet');
    await addMember(quiet, family.editor, 'editor');
    await seenAt(family.cookbookId, family.owner, 1);
    await seenAt(quiet, family.owner, 1);
    await addRecipe(family.cookbookId, family.editor, 2);
    const ids = await unreadCookbookIds(testDb(), family.owner, [family.cookbookId, quiet]);
    expect(ids).toEqual(new Set([family.cookbookId]));
  });

  it('a removed member gets no dot, though their old visit is still there', async () => {
    const family = await seedFamily();
    await seenAt(family.cookbookId, family.editor, 1);
    await addRecipe(family.cookbookId, family.owner, 2);
    await removeMember(testDb(), family.cookbookId, family.editor);
    expect(await unread(family.editor, family.cookbookId)).toBe(false);
  });
  // regression: a stale visit row from before leaving was preferred over the
  // new join time, so everything added while they were out showed as news.
  it('a member who left and came back is not told about what happened while they were out', async () => {
    const family = await seedFamily();
    await seenAt(family.cookbookId, family.editor, 1);
    await removeMember(testDb(), family.cookbookId, family.editor);
    await addRecipe(family.cookbookId, family.owner, 2);
    await testDb()
      .insert(cookbookMembers)
      .values({
        cookbookId: family.cookbookId,
        userId: family.editor,
        role: 'viewer',
        createdAt: later(3),
      });
    expect(await unread(family.editor, family.cookbookId)).toBe(false);
    await addRecipe(family.cookbookId, family.owner, 4);
    expect(await unread(family.editor, family.cookbookId)).toBe(true);
  });
});

describe('markCookbookSeen', () => {
  it.each(['owner', 'editor', 'viewer'] as const)('clears the %s dot', async (who) => {
    const family = await seedFamily();
    const by = who === 'owner' ? family.editor : family.owner;
    // Everyone has been in for an hour and last looked ten minutes ago.
    await testDb()
      .update(cookbooks)
      .set({ createdAt: later(-60) });
    await testDb()
      .update(cookbookMembers)
      .set({ createdAt: later(-60) });
    await seenAt(family.cookbookId, family[who], -10);
    await addRecipe(family.cookbookId, by, -5);
    expect(await unread(family[who], family.cookbookId)).toBe(true);
    await markCookbookSeen(testDb(), family[who], family.cookbookId);
    expect(await visitOf(family.cookbookId, family[who])).toBeDefined();
    expect(await unread(family[who], family.cookbookId)).toBe(false);
  });

  it('writes nothing for a stranger or a missing cookbook', async () => {
    const family = await seedFamily();
    await markCookbookSeen(testDb(), family.stranger, family.cookbookId);
    await markCookbookSeen(testDb(), family.owner, 'missing');
    expect(await testDb().select().from(cookbookVisits)).toEqual([]);
  });

  it('only moves forward when two visits overlap', async () => {
    const family = await seedFamily();
    await seenAt(family.cookbookId, family.viewer, 30);
    await markCookbookSeen(testDb(), family.viewer, family.cookbookId);
    const row = await visitOf(family.cookbookId, family.viewer);
    expect(row.seenAt.getTime()).toBeGreaterThan(later(29).getTime());
  });

  it('moves forward on a later visit', async () => {
    const family = await seedFamily();
    await seenAt(family.cookbookId, family.viewer, -30);
    await markCookbookSeen(testDb(), family.viewer, family.cookbookId);
    const row = await visitOf(family.cookbookId, family.viewer);
    expect(row.seenAt.getTime()).toBeGreaterThan(later(-1).getTime());
  });

  it('goes with the cookbook and with the account', async () => {
    const family = await seedFamily();
    await markCookbookSeen(testDb(), family.owner, family.cookbookId);
    await markCookbookSeen(testDb(), family.viewer, family.cookbookId);
    await testDb().delete(users).where(eq(users.id, family.viewer));
    expect(await visitOf(family.cookbookId, family.viewer)).toBeUndefined();
    await deleteCookbook(testDb(), family.cookbookId);
    expect(await testDb().select().from(cookbookVisits)).toEqual([]);
  });
});

describe('opening a recipe (markCookbookSeenOnRead, as the recipe page calls it)', () => {
  const reading = new Headers({ accept: 'text/html' });

  /** What the recipe page does: open the recipe for `userId`, then mark its cookbook seen. */
  async function openRecipe(userId: string, recipeId: string, headers = reading) {
    const found = await getRecipeForUser(testDb(), userId, recipeId);
    if (!found) return false;
    await markCookbookSeenOnRead(testDb(), userId, found.recipe.cookbookId, headers);
    return true;
  }

  /** Everyone has been in for an hour; a recipe by a gone account arrived five minutes ago. */
  async function newsFiveMinutesAgo() {
    const family = await seedFamily();
    await testDb()
      .update(cookbooks)
      .set({ createdAt: later(-60) });
    await testDb()
      .update(cookbookMembers)
      .set({ createdAt: later(-60) });
    const recipeId = await addRecipe(family.cookbookId, null, -5);
    return { family, recipeId };
  }

  // regression: COOK-48. Only the cookbook page cleared the dot, so reading
  // the news through one of its recipes (search, the shelf, a link) left it.
  it.each(['owner', 'editor', 'viewer'] as const)('clears the %s dot', async (who) => {
    const { family, recipeId } = await newsFiveMinutesAgo();
    await seenAt(family.cookbookId, family[who], -10);
    expect(await unread(family[who], family.cookbookId)).toBe(true);
    expect(await openRecipe(family[who], recipeId)).toBe(true);
    expect(await unread(family[who], family.cookbookId)).toBe(false);
  });

  it('writes nothing for a stranger, even straight past the recipe check', async () => {
    const { family, recipeId } = await newsFiveMinutesAgo();
    expect(await openRecipe(family.stranger, recipeId)).toBe(false);
    await markCookbookSeenOnRead(testDb(), family.stranger, family.cookbookId, reading);
    await markCookbookSeenOnRead(testDb(), family.owner, 'missing', reading);
    expect(await testDb().select().from(cookbookVisits)).toEqual([]);
  });

  it('never moves the time back', async () => {
    const { family, recipeId } = await newsFiveMinutesAgo();
    await seenAt(family.cookbookId, family.viewer, 30);
    await openRecipe(family.viewer, recipeId);
    const row = await visitOf(family.cookbookId, family.viewer);
    expect(row.seenAt.getTime()).toBeGreaterThan(later(29).getTime());
  });

  // regression: COOK-48. The offline worker re-fetches each opened recipe in
  // the background to keep it; that copy isn't the person reading the news.
  it.each([
    ['the offline worker', { [BACKGROUND_SAVE_HEADER]: '1' }],
    ['a browser prefetch', { 'sec-purpose': 'prefetch' }],
  ])('leaves the dot for %s', async (_, headers) => {
    const { family, recipeId } = await newsFiveMinutesAgo();
    await seenAt(family.cookbookId, family.viewer, -10);
    expect(await openRecipe(family.viewer, recipeId, new Headers(headers))).toBe(true);
    expect(await unread(family.viewer, family.cookbookId)).toBe(true);
    const row = await visitOf(family.cookbookId, family.viewer);
    expect(row.seenAt.getTime()).toBeLessThan(later(-9).getTime());
  });
});
