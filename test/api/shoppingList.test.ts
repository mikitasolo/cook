import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { shoppingLists } from '@/db/schema';
import { SHOPPING_LIST_MAX, type ShoppingItem } from '@/lib/shoppingList';
import { setupTestDb, testDb } from '../db';
import { seedFamily, seedUser } from './seed';

vi.mock('@/db/client', async () => (await import('../db')).mockDbClient());
const currentUser = vi.hoisted(() => vi.fn());
vi.mock('@/lib/session', () => ({ getCurrentUser: currentUser }));

const { getShoppingListAction, importLocalShoppingListAction, saveShoppingListAction } =
  await import('@/app/(app)/shopping-list/actions');
const { getShoppingList, importLocalShoppingList, saveShoppingList } =
  await import('@/lib/shoppingListData');

setupTestDb();

const INVALID = { error: 'invalid' };
const SIGNED_OUT = { error: 'signed-out' };

/** A list answer, failing the test on a refusal. */
function listOf(result: unknown) {
  expect(result).toHaveProperty('items');
  return result as { items: ShoppingItem[]; version: number };
}

function signedInAs(id: string | null) {
  currentUser.mockResolvedValue(id ? { id, name: 'Someone', image: null } : null);
}

function line(id: string, name = id, extra: Partial<ShoppingItem> = {}): ShoppingItem {
  return { id, name, quantity: null, unit: null, note: null, checked: false, from: [], ...extra };
}

async function rowOf(userId: string) {
  const [row] = await testDb().select().from(shoppingLists).where(eq(shoppingLists.userId, userId));
  return row ?? null;
}

beforeEach(() => {
  currentUser.mockReset();
});

describe('who can reach a list', () => {
  // A background reload on a recipe page must not send the reader away.
  it('answers a signed-out visitor from every action without redirecting, touching nothing', async () => {
    await seedFamily();
    signedInAs(null);
    expect(await getShoppingListAction()).toEqual(SIGNED_OUT);
    expect(await saveShoppingListAction([line('a')], 0)).toEqual(SIGNED_OUT);
    expect(await importLocalShoppingListAction([line('a')])).toEqual(SIGNED_OUT);
    expect(await testDb().select().from(shoppingLists)).toEqual([]);
  });

  it('gives a new person an empty list at version 0', async () => {
    signedInAs(await seedUser('Nina'));
    expect(await getShoppingListAction()).toEqual({ items: [], version: 0 });
  });

  it('reads and writes only the caller’s own list, whatever their role in a shared cookbook', async () => {
    const { owner, editor, viewer, stranger } = await seedFamily();
    for (const [userId, name] of [
      [owner, 'Owner’s rice'],
      [editor, 'Editor’s beets'],
      [viewer, 'Viewer’s milk'],
    ] as const) {
      signedInAs(userId);
      expect(await saveShoppingListAction([line(`${userId}-1`, name)], 0)).toEqual({
        saved: true,
        version: 1,
      });
    }

    // Sharing a cookbook shares nothing of anyone's list.
    for (const userId of [owner, editor, viewer]) {
      signedInAs(userId);
      const { items } = listOf(await getShoppingListAction());
      expect(items.map((item) => item.id)).toEqual([`${userId}-1`]);
    }
    signedInAs(stranger);
    expect(await getShoppingListAction()).toEqual({ items: [], version: 0 });

    // The stranger saving and bringing a list in changes only theirs.
    expect(await saveShoppingListAction([line('s-1', 'Stranger’s bread')], 0)).toEqual({
      saved: true,
      version: 1,
    });
    await importLocalShoppingListAction([line('s-2')]);
    for (const userId of [owner, editor, viewer]) {
      const row = await rowOf(userId);
      expect(row.version).toBe(1);
      expect(row.items.map((item) => item.id)).toEqual([`${userId}-1`]);
    }
  });

  it('takes no user id from the browser: a list is named by the session alone', async () => {
    const { owner, viewer } = await seedFamily();
    signedInAs(owner);
    await saveShoppingListAction([line('o-1', 'Owner’s rice')], 0);
    signedInAs(viewer);
    // Extra arguments a crafted request might send are ignored.
    const save = saveShoppingListAction as unknown as (...args: unknown[]) => Promise<unknown>;
    await save([line('v-1')], 0, owner);
    const get = getShoppingListAction as unknown as (...args: unknown[]) => Promise<unknown>;
    expect(await get(owner)).toEqual({ items: [line('v-1')], version: 1 });
    expect((await rowOf(owner)).items).toEqual([line('o-1', 'Owner’s rice')]);
  });
});

describe('saving', () => {
  it('saves the whole list and bumps the version each time', async () => {
    const user = await seedUser('Nina');
    signedInAs(user);
    expect(await saveShoppingListAction([line('a')], 0)).toEqual({ saved: true, version: 1 });
    expect(await saveShoppingListAction([line('a', 'a', { checked: true }), line('b')], 1)).toEqual(
      { saved: true, version: 2 }
    );
    expect(await getShoppingListAction()).toEqual({
      items: [line('a', 'a', { checked: true }), line('b')],
      version: 2,
    });
  });

  it('refuses a save made from a stale copy and answers the list as it is now', async () => {
    const user = await seedUser('Nina');
    signedInAs(user);
    await saveShoppingListAction([line('a')], 0);
    await saveShoppingListAction([line('a'), line('b')], 1);

    // Another device still at version 1.
    expect(await saveShoppingListAction([line('c')], 1)).toEqual({
      saved: false,
      current: { items: [line('a'), line('b')], version: 2 },
    });
    // A first save from a device that never saw the list is stale too.
    expect(await saveShoppingListAction([line('d')], 0)).toMatchObject({ saved: false });
    expect((await rowOf(user)).items).toEqual([line('a'), line('b')]);
  });

  it('lets exactly one of two saves from the same version win', async () => {
    const user = await seedUser('Nina');
    await saveShoppingList(testDb(), user, [line('a')], 0);

    const results = await Promise.all([
      saveShoppingList(testDb(), user, [line('a'), line('phone')], 1),
      saveShoppingList(testDb(), user, [line('a'), line('laptop')], 1),
    ]);

    expect(results.filter((result) => result.saved)).toHaveLength(1);
    const row = await rowOf(user);
    expect(row.version).toBe(2);
    expect(row.items).toHaveLength(2);
  });

  it('lets exactly one of two first saves win', async () => {
    const user = await seedUser('Nina');
    const results = await Promise.all([
      saveShoppingList(testDb(), user, [line('phone')], 0),
      saveShoppingList(testDb(), user, [line('laptop')], 0),
    ]);
    expect(results.filter((result) => result.saved)).toHaveLength(1);
    expect((await rowOf(user)).version).toBe(1);
  });

  it('refuses a list that isn’t valid, writing nothing', async () => {
    const user = await seedUser('Nina');
    signedInAs(user);
    const tooMany = Array.from({ length: SHOPPING_LIST_MAX + 1 }, (_, i) => line(`l${i}`));
    for (const items of [
      'nope',
      null,
      [{ id: 'a' }],
      [line('a'), line('a', 'again')],
      [line('a', 'x'.repeat(201))],
      tooMany,
    ]) {
      expect(await saveShoppingListAction(items, 0)).toEqual(INVALID);
    }
    for (const version of [-1, 1.5, '0', null, Number.MAX_VALUE]) {
      expect(await saveShoppingListAction([line('a')], version)).toEqual(INVALID);
    }
    expect(await rowOf(user)).toBeNull();
  });

  it('drops a stored line that no longer reads, keeping the rest', async () => {
    const user = await seedUser('Nina');
    await testDb()
      .insert(shoppingLists)
      .values({
        userId: user,
        items: [{ id: 1 } as unknown as ShoppingItem, line('a')],
        version: 4,
      });
    expect(await getShoppingList(testDb(), user)).toEqual({ items: [line('a')], version: 4 });
  });
});

describe('bringing in a list kept in the browser', () => {
  it('puts its lines after the saved ones and bumps the version', async () => {
    const user = await seedUser('Nina');
    signedInAs(user);
    await saveShoppingListAction([line('a')], 0);

    expect(await importLocalShoppingListAction([line('x'), line('a', 'changed')])).toEqual({
      items: [line('a'), line('x')],
      version: 2,
    });
  });

  it('starts a list for someone who had none', async () => {
    const user = await seedUser('Nina');
    signedInAs(user);
    expect(await importLocalShoppingListAction([line('x')])).toEqual({
      items: [line('x')],
      version: 1,
    });
  });

  it('adds the same list once, even from two tabs at the same moment', async () => {
    const user = await seedUser('Nina');
    const local = [line('x'), line('y')];
    await Promise.all([
      importLocalShoppingList(testDb(), user, local),
      importLocalShoppingList(testDb(), user, local),
    ]);
    expect((await rowOf(user)).items).toEqual(local);

    // And again later: nothing new, the version stays.
    const before = (await rowOf(user)).version;
    expect(await importLocalShoppingList(testDb(), user, local)).toEqual({
      items: local,
      version: before,
    });
  });

  it('drops lines that don’t read and stops at the cap', async () => {
    const user = await seedUser('Nina');
    signedInAs(user);
    const many = Array.from({ length: SHOPPING_LIST_MAX + 3 }, (_, i) => line(`l${i}`));
    const { items } = listOf(await importLocalShoppingListAction([{ id: 7 }, 'junk', ...many]));
    expect(items).toHaveLength(SHOPPING_LIST_MAX);
    expect(await importLocalShoppingListAction('not a list')).toMatchObject({
      items: expect.any(Array),
    });
  });

  it('makes a stale save from before the merge lose, not the merged lines', async () => {
    const user = await seedUser('Nina');
    signedInAs(user);
    await saveShoppingListAction([line('a')], 0);
    await importLocalShoppingListAction([line('x')]);
    expect(await saveShoppingListAction([], 1)).toMatchObject({ saved: false });
    expect((await rowOf(user)).items).toEqual([line('a'), line('x')]);
  });
});
