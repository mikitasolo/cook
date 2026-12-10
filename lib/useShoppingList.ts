'use client';

import { useCallback, useSyncExternalStore } from 'react';
import { parseShoppingList, shoppingListKey, type ShoppingItem } from './shoppingList';

const CHANGED = 'cook:shopping-list-changed';

function subscribe(onChange: () => void) {
  window.addEventListener('storage', onChange);
  window.addEventListener(CHANGED, onChange);
  return () => {
    window.removeEventListener('storage', onChange);
    window.removeEventListener(CHANGED, onChange);
  };
}

function readRaw(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** Writes the list and tells every user of it in this tab (other tabs get `storage`). */
function save(key: string, list: ShoppingItem[]): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(list));
  } catch {
    return false;
  }
  window.dispatchEvent(new Event(CHANGED));
  return true;
}

/**
 * The per-person shopping list kept in this browser. `list` is null until the
 * browser has been read (the server render has no list). `update` returns
 * false when the browser refused to store it.
 */
export function useShoppingList(userId: string): {
  list: ShoppingItem[] | null;
  update: (change: (list: ShoppingItem[]) => ShoppingItem[]) => boolean;
} {
  // The raw string is the snapshot: stable between reads, so no render loop.
  const key = shoppingListKey(userId);
  const raw = useSyncExternalStore(
    subscribe,
    () => readRaw(key),
    () => undefined
  );
  const list = raw === undefined ? null : parseShoppingList(raw);
  const update = useCallback(
    (change: (list: ShoppingItem[]) => ShoppingItem[]) =>
      save(key, change(parseShoppingList(readRaw(key)))),
    [key]
  );
  return { list, update };
}
