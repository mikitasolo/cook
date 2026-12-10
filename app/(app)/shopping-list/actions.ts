'use server';

import { getDb } from '@/db/client';
import { sanitizeShoppingList, shoppingListSchema } from '@/lib/shoppingList';
import {
  getShoppingList,
  importLocalShoppingList,
  saveShoppingList,
  type SaveResult,
  type SavedShoppingList,
} from '@/lib/shoppingListData';
import { getCurrentUser } from '@/lib/session';

/*
 * The shopping list's server actions (COOK-34). A list is personal: each
 * action reads the caller from the session and works on their own list only.
 * None takes a user id, so there is no way to name someone else's list.
 *
 * They run in the background on any page with the list (a reload when the tab
 * comes back into view), so a signed-out caller gets an answer, not a
 * redirect away from the recipe they were reading; the page's own
 * `requireUser` sends them to sign in on the next navigation.
 */

const INVALID = { error: 'invalid' } as const;
const SIGNED_OUT = { error: 'signed-out' } as const;
type Refused = typeof INVALID | typeof SIGNED_OUT;

async function currentUserId(): Promise<string | null> {
  return (await getCurrentUser())?.id ?? null;
}

/** The caller's list and its version. */
export async function getShoppingListAction(): Promise<SavedShoppingList | Refused> {
  const userId = await currentUserId();
  if (!userId) return SIGNED_OUT;
  return getShoppingList(await getDb(), userId);
}

/**
 * Saves the caller's whole list, if their saved list is still at
 * `baseVersion`; otherwise answers the list as it is now.
 */
export async function saveShoppingListAction(
  items: unknown,
  baseVersion: unknown
): Promise<SaveResult | Refused> {
  const userId = await currentUserId();
  if (!userId) return SIGNED_OUT;
  const parsed = shoppingListSchema.safeParse(items);
  if (
    !parsed.success ||
    typeof baseVersion !== 'number' ||
    !Number.isSafeInteger(baseVersion) ||
    baseVersion < 0
  ) {
    return INVALID;
  }
  return saveShoppingList(await getDb(), userId, parsed.data, baseVersion);
}

/**
 * Brings the list this browser kept before syncing into the caller's saved
 * list (lines that don't parse are dropped, as reading them locally does).
 */
export async function importLocalShoppingListAction(
  items: unknown
): Promise<SavedShoppingList | Refused> {
  const userId = await currentUserId();
  if (!userId) return SIGNED_OUT;
  return importLocalShoppingList(await getDb(), userId, sanitizeShoppingList(items));
}
