import 'server-only';
import { eq, sql } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { shoppingLists } from '@/db/schema';
import { mergeLocalList, sanitizeShoppingList, type ShoppingItem } from '@/lib/shoppingList';

/*
 * A person's saved shopping list (COOK-34). Every function takes the user id
 * the caller got from the session, never one from the browser: a list is only
 * ever read or written by its owner. No row is the same as an empty list at
 * version 0.
 */

export interface SavedShoppingList {
  items: ShoppingItem[];
  version: number;
}

/** The person's list and its version; an empty list at version 0 before the first save. */
export async function getShoppingList(db: Db, userId: string): Promise<SavedShoppingList> {
  const [row] = await db
    .select({ items: shoppingLists.items, version: shoppingLists.version })
    .from(shoppingLists)
    .where(eq(shoppingLists.userId, userId));
  // Read back through the schema: a stored line that no longer parses is dropped.
  return row
    ? { items: sanitizeShoppingList(row.items), version: row.version }
    : { items: [], version: 0 };
}

export type SaveResult =
  { saved: true; version: number } | { saved: false; current: SavedShoppingList };

/**
 * Saves the whole list, only if the saved one is still at `baseVersion` (the
 * one the browser edited). The check and the write are one statement, so two
 * saves from the same version can't both win: the second is refused with the
 * list as it is now, for the browser to apply its change to again.
 */
export async function saveShoppingList(
  db: Db,
  userId: string,
  items: ShoppingItem[],
  baseVersion: number
): Promise<SaveResult> {
  const [row] = await db
    .insert(shoppingLists)
    .values({ userId, items, version: 1 })
    .onConflictDoUpdate({
      target: shoppingLists.userId,
      set: {
        items: sql`excluded.items`,
        version: sql`${shoppingLists.version} + 1`,
        updatedAt: sql`now()`,
      },
      setWhere: eq(shoppingLists.version, baseVersion),
    })
    .returning({ version: shoppingLists.version });
  // No row yet: the first save inserts at version 1. A row: updated only from
  // the version the browser edited, else nothing comes back.
  if (row) return { saved: true, version: row.version };
  return { saved: false, current: await getShoppingList(db, userId) };
}

/**
 * Brings a list kept in a browser before syncing into the saved one, once:
 * the row is locked while the two are merged (`mergeLocalList`, which skips
 * lines already there by id), so two tabs doing it at once add it once.
 */
export async function importLocalShoppingList(
  db: Db,
  userId: string,
  local: ShoppingItem[]
): Promise<SavedShoppingList> {
  return db.transaction(async (tx) => {
    await tx.insert(shoppingLists).values({ userId }).onConflictDoNothing();
    const [row] = await tx
      .select({ items: shoppingLists.items, version: shoppingLists.version })
      .from(shoppingLists)
      .where(eq(shoppingLists.userId, userId))
      .for('update');
    const saved = sanitizeShoppingList(row.items);
    const merged = mergeLocalList(saved, local);
    if (merged.length === saved.length) return { items: saved, version: row.version };
    const [updated] = await tx
      .update(shoppingLists)
      .set({ items: merged, version: sql`${shoppingLists.version} + 1`, updatedAt: sql`now()` })
      .where(eq(shoppingLists.userId, userId))
      .returning({ version: shoppingLists.version });
    return { items: merged, version: updated.version };
  });
}
