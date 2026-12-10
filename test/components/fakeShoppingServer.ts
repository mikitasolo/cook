import { act } from '@testing-library/react';
import { vi } from 'vitest';
import type { ShoppingItem } from '@/lib/shoppingList';

/**
 * A stand-in for the shopping list's server actions in component tests: one
 * saved list with the real version rule. Mock the actions with
 *
 *   vi.mock('@/app/(app)/shopping-list/actions', async () =>
 *     (await import('./fakeShoppingServer')).fakeShoppingActions());
 *
 * and call `resetShoppingServer()` before each test.
 */
export const shoppingServer = {
  items: [] as ShoppingItem[],
  version: 0,
  /** Every call rejects, as when the network is down. */
  fail: false,
  imported: [] as unknown[],
};

const check = async () => {
  if (shoppingServer.fail) throw new Error('offline');
};

export const fakeActions = {
  getShoppingListAction: vi.fn(async () => {
    await check();
    return { items: shoppingServer.items, version: shoppingServer.version };
  }),
  saveShoppingListAction: vi.fn(async (items: ShoppingItem[], base: number) => {
    await check();
    if (base !== shoppingServer.version) {
      return {
        saved: false as const,
        current: { items: shoppingServer.items, version: shoppingServer.version },
      };
    }
    shoppingServer.items = items;
    shoppingServer.version += 1;
    return { saved: true as const, version: shoppingServer.version };
  }),
  importLocalShoppingListAction: vi.fn(async (items: ShoppingItem[]) => {
    await check();
    shoppingServer.imported.push(items);
    const ids = new Set(shoppingServer.items.map((item) => item.id));
    shoppingServer.items = [...shoppingServer.items, ...items.filter((item) => !ids.has(item.id))];
    shoppingServer.version += 1;
    return { items: shoppingServer.items, version: shoppingServer.version };
  }),
};

export function fakeShoppingActions() {
  return fakeActions;
}

/** An empty list, a working network, and every browser-side copy forgotten. */
export async function resetShoppingServer() {
  Object.assign(shoppingServer, { items: [], version: 0, fail: false, imported: [] });
  Object.values(fakeActions).forEach((fn) => fn.mockClear());
  (await import('@/lib/useShoppingList')).resetShoppingListStores();
}

/** Lets every pending load and save answer. */
export function settle() {
  return act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));
}
