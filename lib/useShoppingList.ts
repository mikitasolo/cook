'use client';

import { useCallback, useSyncExternalStore } from 'react';
import { parseShoppingList, SHOPPING_LIST_KEY, type ShoppingItem } from './shoppingList';

const CHANGED = 'cook:shopping-list-changed';

function subscribe(onChange: () => void) {
  window.addEventListener('storage', onChange);
  window.addEventListener(CHANGED, onChange);
  return () => {
    window.removeEventListener('storage', onChange);
    window.removeEventListener(CHANGED, onChange);
  };
}

function readRaw(): string | null {
  try {
    return localStorage.getItem(SHOPPING_LIST_KEY);
  } catch {
    return null;
  }
}

/** Writes the list and tells every user of it in this tab (other tabs get `storage`). */
function save(list: ShoppingItem[]): boolean {
  try {
    localStorage.setItem(SHOPPING_LIST_KEY, JSON.stringify(list));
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
export function useShoppingList(): {
  list: ShoppingItem[] | null;
  update: (change: (list: ShoppingItem[]) => ShoppingItem[]) => boolean;
} {
  // The raw string is the snapshot: stable between reads, so no render loop.
  const raw = useSyncExternalStore(subscribe, readRaw, () => undefined);
  const list = raw === undefined ? null : parseShoppingList(raw);
  const update = useCallback((change: (list: ShoppingItem[]) => ShoppingItem[]) => {
    return save(change(parseShoppingList(readRaw())));
  }, []);
  return { list, update };
}
