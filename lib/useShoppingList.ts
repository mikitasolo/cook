'use client';

import { useSyncExternalStore } from 'react';
import {
  getShoppingListAction,
  importLocalShoppingListAction,
  saveShoppingListAction,
} from '@/app/(app)/shopping-list/actions';
import { parseShoppingList, shoppingListKey, type ShoppingItem } from './shoppingList';
import type { SavedShoppingList } from './shoppingListData';

/*
 * The person's shopping list in the browser (COOK-34). The list is saved in
 * the database; this keeps one copy per tab, shows edits at once, and saves
 * them in the background, one save at a time:
 *
 * - A save names the version it was made from. If the list changed since
 *   (another device or tab), the server refuses it with the list as it is now,
 *   and the edits not yet saved are applied again on top of that, then saved.
 * - A save that fails (offline, server error, signed out) puts the list back
 *   as last saved, says so, and loads it again (a save whose answer was lost
 *   may have landed): what's on screen is never something that isn't saved.
 * - After a save, the other tabs of this browser are told to load it again
 *   (a BroadcastChannel), so two windows side by side agree.
 * - On the first load, a list this browser kept before syncing (localStorage)
 *   is merged in once and then removed from the browser.
 * - The list is loaded again when a page using it opens, when the tab comes
 *   back into view and when the browser is back online, unless edits are
 *   waiting to be saved. While the browser is offline it isn't asked for (it
 *   would only fail), so adding then says it couldn't be saved.
 *
 * The data comes from server actions (POST), which the offline service worker
 * never caches.
 */

type Change = (list: ShoppingItem[]) => ShoppingItem[];

interface PendingChange {
  change: Change;
  done?: (saved: boolean) => void;
}

export type ShoppingListStatus = 'loading' | 'ready' | 'failed';

export interface ShoppingListSnapshot {
  /** Null until the list is loaded. */
  list: ShoppingItem[] | null;
  status: ShoppingListStatus;
  /** The last edit couldn't be saved, so the list went back to how it was saved. */
  saveFailed: boolean;
}

const LOADING: ShoppingListSnapshot = { list: null, status: 'loading', saveFailed: false };
/** Conflicts in a row before a save gives up. */
const MAX_CONFLICTS = 3;
const CHANNEL = 'cook:shopping-list';

/** An action's answer, or a throw when it refused (signed out, invalid). */
function answered<T extends object>(result: T): Exclude<T, { error: string }> {
  if ('error' in result) throw new Error(String(result.error));
  return result as Exclude<T, { error: string }>;
}

const fold = (pending: PendingChange[], list: ShoppingItem[]) =>
  pending.reduce((current, { change }) => change(current), list);

function readLocal(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function removeLocal(key: string) {
  try {
    localStorage.removeItem(key);
  } catch {
    // A browser that refuses storage can't have kept a list either.
  }
}

class ShoppingListStore {
  private snapshot: ShoppingListSnapshot = LOADING;
  private base: SavedShoppingList | null = null;
  private pending: PendingChange[] = [];
  private saving = false;
  private loading: Promise<void> | null = null;
  private listeners = new Set<() => void>();
  private channel: BroadcastChannel | null = null;

  constructor(private readonly userId: string) {}

  getSnapshot = () => this.snapshot;

  subscribe = (listener: () => void) => {
    const first = this.listeners.size === 0;
    this.listeners.add(listener);
    if (first) {
      document.addEventListener('visibilitychange', this.onVisible);
      window.addEventListener('online', this.onOnline);
      if (typeof BroadcastChannel !== 'undefined') {
        this.channel = new BroadcastChannel(CHANNEL);
        this.channel.onmessage = (event: MessageEvent) => {
          if (event.data === this.userId) void this.refresh();
        };
      }
      void this.refresh();
    }
    return () => {
      this.listeners.delete(listener);
      if (this.listeners.size === 0) {
        document.removeEventListener('visibilitychange', this.onVisible);
        window.removeEventListener('online', this.onOnline);
        this.channel?.close();
        this.channel = null;
      }
    };
  };

  /**
   * Applies an edit at once and saves it in the background. False when the
   * list isn't loaded yet (or couldn't be), so nothing changed.
   */
  update = (change: Change): boolean => {
    if (this.snapshot.status !== 'ready' || !this.snapshot.list) return false;
    this.pending.push({ change });
    this.set({ list: change(this.snapshot.list), saveFailed: false });
    void this.flush();
    return true;
  };

  /**
   * Waits for the list to load, applies the edit, and answers once it is
   * saved: true, or false when it couldn't be loaded or saved.
   */
  apply = async (change: Change): Promise<boolean> => {
    if (this.snapshot.status !== 'ready') await this.refresh();
    if (this.snapshot.status !== 'ready' || !this.snapshot.list) return false;
    return new Promise<boolean>((resolve) => {
      this.pending.push({ change, done: resolve });
      this.set({ list: change(this.snapshot.list!), saveFailed: false });
      void this.flush();
    });
  };

  /** Loads the list again (after a failed load, or to pick up another device's edits). */
  refresh = (): Promise<void> => {
    if (this.loading) return this.loading;
    if (this.saving || this.pending.length > 0) return Promise.resolve();
    // Offline (a recipe read from the offline cache), asking would only fail:
    // a first load counts as failed, and the list loads once back online.
    if (navigator.onLine === false) {
      if (!this.base) this.set({ status: 'failed' });
      return Promise.resolve();
    }
    this.loading = this.load().finally(() => {
      this.loading = null;
      void this.flush();
    });
    return this.loading;
  };

  private onVisible = () => {
    if (document.visibilityState === 'visible') void this.refresh();
  };

  private onOnline = () => void this.refresh();

  private set(patch: Partial<ShoppingListSnapshot>) {
    this.snapshot = { ...this.snapshot, ...patch };
    for (const listener of this.listeners) listener();
  }

  private async load() {
    if (this.snapshot.status === 'failed') this.set({ status: 'loading' });
    let saved: SavedShoppingList;
    try {
      saved = await this.loadWithLocal();
    } catch {
      // Keep showing what was loaded before; only a first load fails visibly.
      if (!this.base) this.set({ status: 'failed' });
      return;
    }
    this.base = saved;
    // Edits made while this was loading go on top of the fresh list.
    this.set({ list: fold(this.pending, saved.items), status: 'ready' });
  }

  /** The saved list, with this browser's pre-sync list merged in first if it has one. */
  private async loadWithLocal(): Promise<SavedShoppingList> {
    const key = shoppingListKey(this.userId);
    const local = parseShoppingList(readLocal(key));
    if (local.length === 0) return answered(await getShoppingListAction());
    const merged = answered(await importLocalShoppingListAction(local));
    // Only once the server has it: a failed merge is tried again next time.
    removeLocal(key);
    return merged;
  }

  private async flush() {
    if (this.saving || this.loading || !this.base || this.pending.length === 0) return;
    this.saving = true;
    let conflicts = 0;
    let savedAny = false;
    let failed = false;
    try {
      while (this.pending.length > 0) {
        const sent = this.pending.length;
        const items = this.snapshot.list ?? [];
        const result = await saveShoppingListAction(items, this.base.version);
        if ('error' in result) throw new Error('Refused');
        if (result.saved) {
          this.base = { items, version: result.version };
          for (const { done } of this.pending.splice(0, sent)) done?.(true);
          conflicts = 0;
          savedAny = true;
        } else {
          if (++conflicts > MAX_CONFLICTS) throw new Error('Conflict');
          this.base = result.current;
          this.set({ list: fold(this.pending, result.current.items) });
        }
      }
    } catch {
      failed = true;
      const dropped = this.pending.splice(0);
      this.set({ list: this.base?.items ?? [], saveFailed: true });
      for (const { done } of dropped) done?.(false);
    } finally {
      this.saving = false;
    }
    if (savedAny) this.channel?.postMessage(this.userId);
    // A save whose answer was lost may still have landed: show what's saved.
    if (failed) void this.refresh();
  }
}

const stores = new Map<string, ShoppingListStore>();

function storeFor(userId: string): ShoppingListStore {
  let store = stores.get(userId);
  if (!store) {
    store = new ShoppingListStore(userId);
    // Never kept on the server, where this module is shared by every request.
    if (typeof window !== 'undefined') stores.set(userId, store);
  }
  return store;
}

/** For tests: forget every loaded list. */
export function resetShoppingListStores() {
  stores.clear();
}

const serverSnapshot = () => LOADING;

/**
 * The person's shopping list. `list` is null until it has loaded. `update`
 * edits it at once and saves in the background (false when it isn't loaded);
 * `apply` waits for the load and the save and answers whether it was saved.
 */
export function useShoppingList(userId: string): ShoppingListSnapshot & {
  update: (change: Change) => boolean;
  apply: (change: Change) => Promise<boolean>;
  retry: () => Promise<void>;
} {
  const store = storeFor(userId);
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, serverSnapshot);
  return { ...snapshot, update: store.update, apply: store.apply, retry: store.refresh };
}
