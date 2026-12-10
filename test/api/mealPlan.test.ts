import { and, eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cookbookMembers, cookbooks, cookLogs, mealPlanEntries, recipes, users } from '@/db/schema';
import { addDays, todayIn } from '@/lib/calendarDate';
import { translator } from '@/lib/i18n/translate';
import { setupTestDb, testDb } from '../db';
import { addMember, seedCookbook, seedFamily, seedUser } from './seed';

vi.mock('@/db/client', async () => (await import('../db')).mockDbClient());
const currentUser = vi.hoisted(() => vi.fn());
vi.mock('@/lib/session', () => ({ getCurrentUser: currentUser }));
vi.mock('@/lib/i18n/server', async () => {
  const { translator } = await import('@/lib/i18n/translate');
  return { getT: async () => translator('en'), getLocale: async () => 'en' };
});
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
const { createRecipe } = data;
const { addToPlanAction, removeFromPlanAction, cookFromPlanAction } =
  await import('@/app/(app)/plan/actions');
const { addToPlan, planEntries, removeFromPlan } = await import('@/lib/mealPlan/data');
const { recipeInputSchema } = await import('@/lib/recipes/types');

setupTestDb();

const t = translator('en');
const GONE = { ok: false, error: t('plan.error.gone') };
const OK = { ok: true };
const TODAY = todayIn('UTC');
const MONDAY = '2026-12-07';
const SUNDAY = '2026-12-13';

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
      ingredients: [
        { id: 'i1', kind: 'item', quantity: '2', unit: null, name: 'beets', note: null },
      ],
      steps: [],
      notes: '',
      sourceUrl: '',
      tags: [],
    })
  );
  return recipe.id;
}

const entryRows = () => testDb().select().from(mealPlanEntries);
const logRows = () => testDb().select().from(cookLogs);

async function removeMember(cookbookId: string, userId: string) {
  await testDb()
    .delete(cookbookMembers)
    .where(and(eq(cookbookMembers.cookbookId, cookbookId), eq(cookbookMembers.userId, userId)));
}

beforeEach(() => {
  vi.mocked(data.getRecipeForUser).mockClear();
});

describe('addToPlanAction', () => {
  it.each(['owner', 'editor', 'viewer'] as const)(
    'lets the %s put a recipe they can open on a day of their own plan',
    async (role) => {
      const family = await seedFamily();
      const recipeId = await seedRecipe(family.cookbookId, family.owner);
      signedInAs(family[role]);

      expect(await addToPlanAction(recipeId, MONDAY)).toEqual(OK);
      // The same recipe on the same day twice keeps one entry.
      expect(await addToPlanAction(recipeId, MONDAY)).toEqual(OK);
      expect(await addToPlanAction(recipeId, SUNDAY)).toEqual(OK);

      const plan = await planEntries(testDb(), family[role], MONDAY, SUNDAY);
      expect(plan.map((e) => [e.day, e.title, e.cookbookName, e.cooked])).toEqual([
        [MONDAY, 'Borscht', 'Family', false],
        [SUNDAY, 'Borscht', 'Family', false],
      ]);
      expect(plan[0].ingredients).toHaveLength(1);
    }
  );

  it('answers a stranger exactly like a missing recipe, and writes nothing', async () => {
    const { owner, stranger, cookbookId } = await seedFamily();
    const recipeId = await seedRecipe(cookbookId, owner);
    signedInAs(stranger);
    expect(await addToPlanAction(recipeId, MONDAY)).toEqual(GONE);
    expect(await addToPlanAction('missing-recipe', MONDAY)).toEqual(GONE);
    expect(await entryRows()).toEqual([]);
  });

  it('refuses a day that is not a calendar date, and malformed input', async () => {
    const { owner, cookbookId } = await seedFamily();
    const recipeId = await seedRecipe(cookbookId, owner);
    signedInAs(owner);
    const badDay = { ok: false, error: t('plan.error.day') };
    for (const day of ['2026-02-30', '12/07/2026', '', '1899-12-31', '3000-01-01']) {
      expect(await addToPlanAction(recipeId, day)).toEqual(badDay);
    }
    expect(await addToPlanAction(recipeId, 20261207 as unknown as string)).toEqual(badDay);
    expect(await addToPlanAction({} as unknown as string, MONDAY)).toEqual(GONE);
    expect(await entryRows()).toEqual([]);
  });

  it('sends a signed-out caller to sign in', async () => {
    const { owner, cookbookId } = await seedFamily();
    const recipeId = await seedRecipe(cookbookId, owner);
    signedInAs(null);
    await expect(addToPlanAction(recipeId, MONDAY)).rejects.toThrow('REDIRECT /sign-in');
    await expect(removeFromPlanAction('x')).rejects.toThrow('REDIRECT /sign-in');
    await expect(cookFromPlanAction('x')).rejects.toThrow('REDIRECT /sign-in');
  });

  // regression: a check-then-write gap would let a member removed between the
  // access check and the insert keep planning; the insert re-checks access itself.
  it('writes no entry when access is lost between the check and the write', async () => {
    const { owner, viewer, cookbookId } = await seedFamily();
    const recipeId = await seedRecipe(cookbookId, owner);
    signedInAs(viewer);
    const actual = vi.mocked(data.getRecipeForUser).getMockImplementation()!;
    vi.mocked(data.getRecipeForUser).mockImplementationOnce(async (...args) => {
      const found = await actual(...args);
      await removeMember(cookbookId, viewer);
      return found;
    });
    expect(await addToPlanAction(recipeId, MONDAY)).toEqual(GONE);
    expect(await entryRows()).toEqual([]);
  });
});

describe('removeFromPlanAction', () => {
  it.each(['owner', 'editor', 'viewer'] as const)(
    'lets the %s take their own entry off the plan',
    async (role) => {
      const family = await seedFamily();
      const recipeId = await seedRecipe(family.cookbookId, family.owner);
      const entryId = (await addToPlan(testDb(), family[role], recipeId, MONDAY))!;
      signedInAs(family[role]);
      expect(await removeFromPlanAction(entryId)).toEqual(OK);
      expect(await entryRows()).toEqual([]);
      // Already gone.
      expect(await removeFromPlanAction(entryId)).toEqual(GONE);
    }
  );

  it("never touches someone else's entry: the owner, a member or a stranger", async () => {
    const { owner, editor, viewer, stranger, cookbookId } = await seedFamily();
    const recipeId = await seedRecipe(cookbookId, owner);
    const viewersEntry = (await addToPlan(testDb(), viewer, recipeId, MONDAY))!;
    for (const someone of [owner, editor, stranger]) {
      signedInAs(someone);
      expect(await removeFromPlanAction(viewersEntry)).toEqual(GONE);
    }
    signedInAs(viewer);
    expect(await removeFromPlanAction('missing-entry')).toEqual(GONE);
    expect((await entryRows()).map((r) => r.id)).toEqual([viewersEntry]);
  });

  it('answers a hidden entry (access lost) like a missing one', async () => {
    const { owner, viewer, cookbookId } = await seedFamily();
    const recipeId = await seedRecipe(cookbookId, owner);
    const entryId = (await addToPlan(testDb(), viewer, recipeId, MONDAY))!;
    await removeMember(cookbookId, viewer);
    signedInAs(viewer);
    expect(await removeFromPlanAction(entryId)).toEqual(GONE);
    expect(await removeFromPlan(testDb(), viewer, entryId)).toBe(false);
  });
});

describe('cookFromPlanAction', () => {
  it.each(['owner', 'editor', 'viewer'] as const)(
    'lets the %s turn a planned day into one cook log entry on that day',
    async (role) => {
      const family = await seedFamily();
      const recipeId = await seedRecipe(family.cookbookId, family.owner);
      const entryId = (await addToPlan(testDb(), family[role], recipeId, MONDAY))!;
      signedInAs(family[role]);

      expect(await cookFromPlanAction(entryId)).toEqual(OK);
      // A second tap makes no second entry.
      expect(await cookFromPlanAction(entryId)).toEqual({ ok: true, already: true });

      const logs = await logRows();
      expect(logs).toHaveLength(1);
      expect(logs[0]).toMatchObject({
        recipeId,
        userId: family[role],
        cookedOn: MONDAY,
        rating: null,
        notes: null,
      });
      const [entry] = await planEntries(testDb(), family[role], MONDAY, MONDAY);
      expect(entry.cooked).toBe(true);
    }
  );

  it("never logs from someone else's entry, or a missing one", async () => {
    const { owner, editor, viewer, stranger, cookbookId } = await seedFamily();
    const recipeId = await seedRecipe(cookbookId, owner);
    const viewersEntry = (await addToPlan(testDb(), viewer, recipeId, MONDAY))!;
    for (const someone of [owner, editor, stranger]) {
      signedInAs(someone);
      expect(await cookFromPlanAction(viewersEntry)).toEqual(GONE);
    }
    signedInAs(viewer);
    expect(await cookFromPlanAction('missing-entry')).toEqual(GONE);
    expect(await logRows()).toEqual([]);
  });

  it('refuses a member who lost access since planning', async () => {
    const { owner, viewer, cookbookId } = await seedFamily();
    const recipeId = await seedRecipe(cookbookId, owner);
    const entryId = (await addToPlan(testDb(), viewer, recipeId, MONDAY))!;
    await removeMember(cookbookId, viewer);
    signedInAs(viewer);
    expect(await cookFromPlanAction(entryId)).toEqual(GONE);
    expect(await logRows()).toEqual([]);
  });

  it('refuses a day still in the future, like the cook log', async () => {
    const { owner, cookbookId } = await seedFamily();
    const recipeId = await seedRecipe(cookbookId, owner);
    const entryId = (await addToPlan(testDb(), owner, recipeId, addDays(TODAY, 3)))!;
    signedInAs(owner);
    expect(await cookFromPlanAction(entryId)).toEqual({
      ok: false,
      error: t('plan.error.future'),
    });
    expect(await logRows()).toEqual([]);
  });

  // regression: the entry is re-read under its row lock, so one removed between
  // the check and the log makes no cook log entry.
  it('makes no log when the entry is removed between the check and the write', async () => {
    const { owner, cookbookId } = await seedFamily();
    const recipeId = await seedRecipe(cookbookId, owner);
    const entryId = (await addToPlan(testDb(), owner, recipeId, MONDAY))!;
    signedInAs(owner);
    const actual = vi.mocked(data.getRecipeForUser).getMockImplementation()!;
    vi.mocked(data.getRecipeForUser).mockImplementationOnce(async (...args) => {
      const found = await actual(...args);
      await testDb().delete(mealPlanEntries).where(eq(mealPlanEntries.id, entryId));
      return found;
    });
    expect(await cookFromPlanAction(entryId)).toEqual(GONE);
    expect(await logRows()).toEqual([]);
  });

  // regression: the lock re-read checks access in the same query, so a member
  // removed between the first check and the log makes no cook log entry.
  it('makes no log when access is lost between the check and the write', async () => {
    const { owner, viewer, cookbookId } = await seedFamily();
    const recipeId = await seedRecipe(cookbookId, owner);
    const entryId = (await addToPlan(testDb(), viewer, recipeId, MONDAY))!;
    signedInAs(viewer);
    const actual = vi.mocked(data.getRecipeForUser).getMockImplementation()!;
    vi.mocked(data.getRecipeForUser).mockImplementationOnce(async (...args) => {
      const found = await actual(...args);
      await removeMember(cookbookId, viewer);
      return found;
    });
    expect(await cookFromPlanAction(entryId)).toEqual(GONE);
    expect(await logRows()).toEqual([]);
  });

  // regression: two taps racing past the "already cooked" check make one log,
  // since the second finds the entry cooked under the lock.
  it('makes one log when a tap lands after another logged it', async () => {
    const { owner, cookbookId } = await seedFamily();
    const recipeId = await seedRecipe(cookbookId, owner);
    const entryId = (await addToPlan(testDb(), owner, recipeId, MONDAY))!;
    signedInAs(owner);
    const actual = vi.mocked(data.getRecipeForUser).getMockImplementation()!;
    vi.mocked(data.getRecipeForUser).mockImplementationOnce(async (...args) => {
      const found = await actual(...args);
      // The other tap logs it while this one is between its checks.
      vi.mocked(data.getRecipeForUser).mockImplementationOnce(actual);
      expect(await cookFromPlanAction(entryId)).toEqual(OK);
      return found;
    });
    expect(await cookFromPlanAction(entryId)).toEqual({ ok: true, already: true });
    expect(await logRows()).toHaveLength(1);
  });

  it('can be cooked again once its cook log entry is deleted', async () => {
    const { owner, cookbookId } = await seedFamily();
    const recipeId = await seedRecipe(cookbookId, owner);
    const entryId = (await addToPlan(testDb(), owner, recipeId, MONDAY))!;
    signedInAs(owner);
    await cookFromPlanAction(entryId);
    await testDb().delete(cookLogs);
    const [entry] = await planEntries(testDb(), owner, MONDAY, MONDAY);
    expect(entry.cooked).toBe(false);
    expect(await cookFromPlanAction(entryId)).toEqual(OK);
    expect(await logRows()).toHaveLength(1);
  });
});

describe('planEntries', () => {
  it('shows each person only their own plan, in the week asked for, by day', async () => {
    const { owner, viewer, cookbookId } = await seedFamily();
    const soup = await seedRecipe(cookbookId, owner, 'Soup');
    const pie = await seedRecipe(cookbookId, owner, 'Pie');
    await addToPlan(testDb(), viewer, pie, SUNDAY);
    await addToPlan(testDb(), viewer, soup, MONDAY);
    await addToPlan(testDb(), viewer, soup, addDays(SUNDAY, 1));
    await addToPlan(testDb(), owner, pie, MONDAY);

    const viewers = await planEntries(testDb(), viewer, MONDAY, SUNDAY);
    expect(viewers.map((e) => [e.day, e.title])).toEqual([
      [MONDAY, 'Soup'],
      [SUNDAY, 'Pie'],
    ]);
    const owners = await planEntries(testDb(), owner, MONDAY, SUNDAY);
    expect(owners.map((e) => e.title)).toEqual(['Pie']);
  });

  it('hides entries once access is lost and shows them again on rejoining', async () => {
    const { owner, viewer, cookbookId } = await seedFamily();
    const recipeId = await seedRecipe(cookbookId, owner);
    await addToPlan(testDb(), viewer, recipeId, MONDAY);
    await removeMember(cookbookId, viewer);
    expect(await planEntries(testDb(), viewer, MONDAY, SUNDAY)).toEqual([]);
    await addMember(cookbookId, viewer, 'viewer');
    expect(await planEntries(testDb(), viewer, MONDAY, SUNDAY)).toHaveLength(1);
  });

  it('only plans recipes the person can open', async () => {
    const { owner, stranger, cookbookId } = await seedFamily();
    const recipeId = await seedRecipe(cookbookId, owner);
    expect(await addToPlan(testDb(), stranger, recipeId, MONDAY)).toBeNull();
    const elsewhere = await seedCookbook(await seedUser('Other Owner'), 'Other');
    const other = await seedRecipe(elsewhere, owner);
    expect(await addToPlan(testDb(), owner, other, MONDAY)).toBeNull();
    expect(await entryRows()).toEqual([]);
  });

  it('goes with the recipe, the cookbook and the account', async () => {
    const { owner, viewer, cookbookId } = await seedFamily();
    const soup = await seedRecipe(cookbookId, owner, 'Soup');
    const pie = await seedRecipe(cookbookId, owner, 'Pie');
    await addToPlan(testDb(), viewer, soup, MONDAY);
    await addToPlan(testDb(), owner, pie, MONDAY);
    await addToPlan(testDb(), viewer, pie, MONDAY);

    await testDb().delete(recipes).where(eq(recipes.id, soup));
    expect(await entryRows()).toHaveLength(2);
    await testDb().delete(users).where(eq(users.id, viewer));
    expect((await entryRows()).map((r) => r.userId)).toEqual([owner]);
    await testDb().delete(cookbooks).where(eq(cookbooks.id, cookbookId));
    expect(await entryRows()).toEqual([]);
  });
});

describe('shared plan', () => {
  const ROLES = ['owner', 'editor', 'viewer'] as const;
  const NAMES = { owner: 'Olga Owner', editor: 'Eddie Editor', viewer: 'Vera Viewer' };

  it.each(ROLES)(
    "lets the %s share a meal with the recipe's cookbook, seen by every member",
    async (role) => {
      const family = await seedFamily();
      const recipeId = await seedRecipe(family.cookbookId, family.owner);
      signedInAs(family[role]);
      expect(await addToPlanAction(recipeId, MONDAY, true)).toEqual(OK);

      const [row] = await entryRows();
      expect(row).toMatchObject({ userId: family[role], cookbookId: family.cookbookId });
      for (const other of ROLES) {
        const [seen] = await planEntries(testDb(), family[other], MONDAY, SUNDAY);
        expect(seen).toMatchObject({
          title: 'Borscht',
          cookbookId: family.cookbookId,
          cookbookName: 'Family',
          shared: true,
          mine: other === role,
          plannedBy: other === role ? null : NAMES[role],
          canRemove: other === role || other === 'owner',
        });
        // Display names only: no email anywhere in what the plan shows.
        expect(JSON.stringify(seen)).not.toContain('@');
      }
      expect(await planEntries(testDb(), family.stranger, MONDAY, SUNDAY)).toEqual([]);
    }
  );

  it('keeps a private meal to its planner, and the default is private', async () => {
    const { owner, editor, viewer, cookbookId } = await seedFamily();
    const recipeId = await seedRecipe(cookbookId, owner);
    signedInAs(viewer);
    expect(await addToPlanAction(recipeId, MONDAY)).toEqual(OK);
    expect(await addToPlanAction(recipeId, SUNDAY, false)).toEqual(OK);
    expect((await entryRows()).map((r) => r.cookbookId)).toEqual([null, null]);
    for (const other of [owner, editor]) {
      expect(await planEntries(testDb(), other, MONDAY, SUNDAY)).toEqual([]);
    }
  });

  it('answers a stranger or a missing recipe the same, sharing or not', async () => {
    const { owner, stranger, cookbookId } = await seedFamily();
    const recipeId = await seedRecipe(cookbookId, owner);
    signedInAs(stranger);
    expect(await addToPlanAction(recipeId, MONDAY, true)).toEqual(GONE);
    signedInAs(owner);
    expect(await addToPlanAction('missing-recipe', MONDAY, true)).toEqual(GONE);
    expect(await addToPlanAction(recipeId, MONDAY, 'yes' as unknown as boolean)).toEqual(GONE);
    expect(await entryRows()).toEqual([]);
  });

  it('only ever shares with the recipe’s own cookbook', async () => {
    const { owner, cookbookId } = await seedFamily();
    await seedCookbook(owner, 'Other');
    const recipeId = await seedRecipe(cookbookId, owner);
    await addToPlan(testDb(), owner, recipeId, MONDAY, true);
    expect((await entryRows())[0].cookbookId).toBe(cookbookId);
  });

  // regression: re-adding with "Just me" (the default on a new device) used to
  // make a shared entry private, hiding it from everyone, even once cooked.
  it('keeps one entry when planned again: sharing widens it, "Just me" never narrows it', async () => {
    const { owner, viewer, cookbookId } = await seedFamily();
    const recipeId = await seedRecipe(cookbookId, owner);
    const first = await addToPlan(testDb(), viewer, recipeId, MONDAY);
    expect(await addToPlan(testDb(), viewer, recipeId, MONDAY, true)).toBe(first);
    expect(await planEntries(testDb(), owner, MONDAY, SUNDAY)).toHaveLength(1);
    expect(await addToPlan(testDb(), viewer, recipeId, MONDAY, false)).toBe(first);
    expect(await planEntries(testDb(), owner, MONDAY, SUNDAY)).toHaveLength(1);
    expect(await entryRows()).toHaveLength(1);
    expect((await entryRows())[0].cookbookId).toBe(cookbookId);
  });

  it("never shows one cookbook's shared meals to someone who can only open another", async () => {
    const { owner, cookbookId } = await seedFamily();
    const outsider = await seedUser('Other Owner');
    await seedCookbook(outsider, 'Theirs');
    const recipeId = await seedRecipe(cookbookId, owner);
    await addToPlan(testDb(), owner, recipeId, MONDAY, true);
    expect(await planEntries(testDb(), outsider, MONDAY, SUNDAY)).toEqual([]);
  });

  describe('removing', () => {
    it.each(ROLES)('lets the %s remove a shared meal they added', async (role) => {
      const family = await seedFamily();
      const recipeId = await seedRecipe(family.cookbookId, family.owner);
      const entryId = (await addToPlan(testDb(), family[role], recipeId, MONDAY, true))!;
      signedInAs(family[role]);
      expect(await removeFromPlanAction(entryId)).toEqual(OK);
      expect(await entryRows()).toEqual([]);
    });

    it.each(['editor', 'viewer'] as const)(
      "lets the owner remove the %s's shared meal",
      async (role) => {
        const family = await seedFamily();
        const recipeId = await seedRecipe(family.cookbookId, family.owner);
        const entryId = (await addToPlan(testDb(), family[role], recipeId, MONDAY, true))!;
        signedInAs(family.owner);
        expect(await removeFromPlanAction(entryId)).toEqual(OK);
        expect(await entryRows()).toEqual([]);
      }
    );

    it("never lets a member or a stranger remove someone else's shared meal", async () => {
      const { owner, editor, viewer, stranger, cookbookId } = await seedFamily();
      const recipeId = await seedRecipe(cookbookId, owner);
      const ownersEntry = (await addToPlan(testDb(), owner, recipeId, MONDAY, true))!;
      const viewersEntry = (await addToPlan(testDb(), viewer, recipeId, SUNDAY, true))!;
      for (const [someone, entryId] of [
        [editor, ownersEntry],
        [viewer, ownersEntry],
        [editor, viewersEntry],
        [stranger, ownersEntry],
        [stranger, viewersEntry],
      ] as const) {
        signedInAs(someone);
        expect(await removeFromPlanAction(entryId)).toEqual(GONE);
      }
      expect(await entryRows()).toHaveLength(2);
    });

    it("never lets the owner remove a member's private meal", async () => {
      const { owner, editor, cookbookId } = await seedFamily();
      const recipeId = await seedRecipe(cookbookId, owner);
      const entryId = (await addToPlan(testDb(), editor, recipeId, MONDAY))!;
      signedInAs(owner);
      expect(await removeFromPlanAction(entryId)).toEqual(GONE);
      expect(await entryRows()).toHaveLength(1);
    });

    it("never lets one cookbook's owner remove another cookbook's shared meal", async () => {
      const { owner } = await seedFamily();
      const other = await seedUser('Other Owner');
      const theirs = await seedCookbook(other, 'Theirs');
      await addMember(theirs, owner, 'editor');
      const recipeId = await seedRecipe(theirs, other);
      const entryId = (await addToPlan(testDb(), other, recipeId, MONDAY, true))!;
      signedInAs(owner);
      expect(await removeFromPlanAction(entryId)).toEqual(GONE);
      expect(await entryRows()).toHaveLength(1);
    });
  });

  describe('cooking', () => {
    it.each(ROLES)(
      "lets the %s log someone else's shared meal, in their own name, once",
      async (role) => {
        const family = await seedFamily();
        const recipeId = await seedRecipe(family.cookbookId, family.owner);
        const planner = role === 'viewer' ? family.editor : family.viewer;
        const entryId = (await addToPlan(testDb(), planner, recipeId, MONDAY, true))!;
        signedInAs(family[role]);
        expect(await cookFromPlanAction(entryId)).toEqual(OK);
        // Someone else tapping it afterwards logs nothing more.
        signedInAs(planner);
        expect(await cookFromPlanAction(entryId)).toEqual({ ok: true, already: true });

        const logs = await logRows();
        expect(logs).toHaveLength(1);
        expect(logs[0]).toMatchObject({ recipeId, userId: family[role], cookedOn: MONDAY });
        const [entry] = await planEntries(testDb(), planner, MONDAY, MONDAY);
        expect(entry.cooked).toBe(true);
      }
    );

    it('answers a stranger exactly like a missing entry', async () => {
      const { owner, stranger, cookbookId } = await seedFamily();
      const recipeId = await seedRecipe(cookbookId, owner);
      const entryId = (await addToPlan(testDb(), owner, recipeId, MONDAY, true))!;
      signedInAs(stranger);
      expect(await cookFromPlanAction(entryId)).toEqual(GONE);
      expect(await logRows()).toEqual([]);
    });

    // regression: the lock re-read checks access in the same query, so a member
    // removed between the first check and the log makes no cook log entry from
    // a shared meal either.
    it('makes no log from a shared meal when access is lost between the check and the write', async () => {
      const { owner, viewer, cookbookId } = await seedFamily();
      const recipeId = await seedRecipe(cookbookId, owner);
      const entryId = (await addToPlan(testDb(), owner, recipeId, MONDAY, true))!;
      signedInAs(viewer);
      const actual = vi.mocked(data.getRecipeForUser).getMockImplementation()!;
      vi.mocked(data.getRecipeForUser).mockImplementationOnce(async (...args) => {
        const found = await actual(...args);
        await removeMember(cookbookId, viewer);
        return found;
      });
      expect(await cookFromPlanAction(entryId)).toEqual(GONE);
      expect(await logRows()).toEqual([]);
    });

    // regression: a meal made private between the check and the write is no
    // longer the caller's to log; the lock re-read checks visibility too.
    it('makes no log from a meal made private between the check and the write', async () => {
      const { owner, viewer, cookbookId } = await seedFamily();
      const recipeId = await seedRecipe(cookbookId, owner);
      const entryId = (await addToPlan(testDb(), owner, recipeId, MONDAY, true))!;
      signedInAs(viewer);
      const actual = vi.mocked(data.getRecipeForUser).getMockImplementation()!;
      vi.mocked(data.getRecipeForUser).mockImplementationOnce(async (...args) => {
        const found = await actual(...args);
        await testDb()
          .update(mealPlanEntries)
          .set({ cookbookId: null })
          .where(eq(mealPlanEntries.id, entryId));
        return found;
      });
      expect(await cookFromPlanAction(entryId)).toEqual(GONE);
      expect(await logRows()).toEqual([]);
    });
  });

  describe('losing access', () => {
    it("hides the cookbook's shared meals, and they come back on rejoining", async () => {
      const { owner, viewer, cookbookId } = await seedFamily();
      const recipeId = await seedRecipe(cookbookId, owner);
      const entryId = (await addToPlan(testDb(), owner, recipeId, MONDAY, true))!;
      await removeMember(cookbookId, viewer);
      expect(await planEntries(testDb(), viewer, MONDAY, SUNDAY)).toEqual([]);
      signedInAs(viewer);
      expect(await cookFromPlanAction(entryId)).toEqual(GONE);
      expect(await logRows()).toEqual([]);
      await addMember(cookbookId, viewer, 'viewer');
      expect(await planEntries(testDb(), viewer, MONDAY, SUNDAY)).toHaveLength(1);
    });

    it('hides your own shared meals from you, and keeps them for the others', async () => {
      const { owner, viewer, cookbookId } = await seedFamily();
      const recipeId = await seedRecipe(cookbookId, owner);
      const entryId = (await addToPlan(testDb(), viewer, recipeId, MONDAY, true))!;
      await removeMember(cookbookId, viewer);
      expect(await planEntries(testDb(), viewer, MONDAY, SUNDAY)).toEqual([]);
      signedInAs(viewer);
      expect(await removeFromPlanAction(entryId)).toEqual(GONE);
      const [kept] = await planEntries(testDb(), owner, MONDAY, SUNDAY);
      expect(kept).toMatchObject({ id: entryId, plannedBy: 'Vera Viewer', canRemove: true });
    });

    it('deleting the cookbook deletes its shared meals', async () => {
      const { owner, editor, cookbookId } = await seedFamily();
      const recipeId = await seedRecipe(cookbookId, owner);
      await addToPlan(testDb(), editor, recipeId, MONDAY, true);
      await addToPlan(testDb(), owner, recipeId, MONDAY);
      await testDb().delete(cookbooks).where(eq(cookbooks.id, cookbookId));
      expect(await entryRows()).toEqual([]);
    });
  });
});
