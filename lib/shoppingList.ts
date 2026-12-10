import { z } from 'zod';
import { displayAmount, formatNumber, parseQuantity } from './recipes/scale';
import type { IngredientLine } from './recipes/types';

/**
 * The shopping list: pure logic. The list is the person's own, saved whole in
 * the database (`shopping_lists`, `lib/shoppingListData.ts`) and edited in the
 * browser (`useShoppingList`). Lists from before it was synced lived in
 * localStorage; `mergeLocalList` brings one in once. Merging is conservative: two lines become one only when they are the same
 * ingredient in the same unit and both amounts are numbers we read with
 * confidence. Everything else stays a separate line, so a guess never loses
 * text.
 */

/**
 * Where a list was kept in this browser before it was synced (one per signed-in
 * person). Read once, merged into the saved list, then removed.
 */
export const shoppingListKey = (userId: string) => `cook:shopping-list:${userId}`;
/** A cap that keeps the stored list a reasonable size. */
export const SHOPPING_LIST_MAX = 300;

const FROM_MAX = 30;
/** Longest text each field of a saved line takes (`shoppingItemSchema`). */
const MAX = { name: 200, quantity: 20, unit: 30, note: 200, from: 120 } as const;
const text = (max: number) => z.string().max(max);

export const shoppingItemSchema = z.object({
  id: text(40).min(1),
  name: text(MAX.name).min(1),
  quantity: text(MAX.quantity).nullable(),
  unit: text(MAX.unit).nullable(),
  note: text(MAX.note).nullable(),
  checked: z.boolean(),
  /** Titles of the recipes this line came from. */
  from: z.array(text(MAX.from)).max(FROM_MAX),
});

export type ShoppingItem = z.infer<typeof shoppingItemSchema>;

/** A whole list as a save sends it: every line valid, at most `SHOPPING_LIST_MAX`. */
export const shoppingListSchema = z
  .array(shoppingItemSchema)
  .max(SHOPPING_LIST_MAX)
  .refine((list) => new Set(list.map((item) => item.id)).size === list.length, {
    message: 'Duplicate line id',
  });

/** Any value as a list: the lines that are valid, the first of each id, capped. */
export function sanitizeShoppingList(data: unknown): ShoppingItem[] {
  if (!Array.isArray(data)) return [];
  const seen = new Set<string>();
  const list: ShoppingItem[] = [];
  for (const entry of data) {
    if (list.length >= SHOPPING_LIST_MAX) break;
    const parsed = shoppingItemSchema.safeParse(entry);
    if (!parsed.success || seen.has(parsed.data.id)) continue;
    seen.add(parsed.data.id);
    list.push(parsed.data);
  }
  return list;
}

/**
 * A list kept in a browser before syncing, brought into the saved one: its
 * lines go after the saved lines, except any whose id is already there (so
 * bringing the same list in twice, from two tabs, adds it once). Nothing is
 * summed or dropped beyond the `SHOPPING_LIST_MAX` cap.
 */
export function mergeLocalList(saved: ShoppingItem[], local: ShoppingItem[]): ShoppingItem[] {
  const ids = new Set(saved.map((item) => item.id));
  const next = [...saved];
  for (const item of local) {
    if (next.length >= SHOPPING_LIST_MAX) break;
    if (ids.has(item.id)) continue;
    ids.add(item.id);
    next.push(item);
  }
  return next;
}

/** The stored text as a list; anything unreadable is an empty list. */
export function parseShoppingList(raw: string | null | undefined): ShoppingItem[] {
  if (!raw) return [];
  try {
    const data: unknown = JSON.parse(raw);
    // One bad line is dropped, never the whole list.
    return sanitizeShoppingList(data);
  } catch {
    return [];
  }
}

const collapse = (s: string | null) => (s ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
/** "Cups", "cup." and "cup" are one unit; no further guessing ("g" and "gram" stay apart). */
function unitKey(unit: string | null): string {
  const u = collapse(unit).replace(/\./g, '');
  return u.length > 2 && u.endsWith('s') ? u.slice(0, -1) : u;
}

function newId(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

/** Adds two quantities that are both numbers or ranges; undefined when they can't be added. */
function sumQuantity(a: string | null, b: string | null): string | null | undefined {
  if (a === null && b === null) return null;
  const pa = parseQuantity(a);
  const pb = parseQuantity(b);
  if (!pa || !pb) return undefined;
  const comma = pa.decimalComma || pb.decimalComma;
  const low = formatNumber(pa.low + pb.low, comma);
  const high = formatNumber(pa.high + pb.high, comma);
  return low === high ? low : `${low}–${high}`;
}

/**
 * Puts a recipe's ingredients on the list, scaled by `factor`. A line merges
 * into an existing one only when name, note and unit match and the amounts
 * add up; a merged line that was ticked comes back unticked, since there is
 * more to buy. The list stops growing at `SHOPPING_LIST_MAX` lines. Every
 * line fits `shoppingItemSchema`, so the list always saves: a sum too long to
 * keep stays a separate line, and a scaled amount too long for a line (only
 * absurd numbers) is cut to fit.
 */
export function addRecipeToList(
  list: ShoppingItem[],
  recipeTitle: string,
  lines: IngredientLine[],
  factor = 1
): { list: ShoppingItem[]; added: number } {
  const next = list.map((item) => ({ ...item, from: [...item.from] }));
  const from = recipeTitle.slice(0, MAX.from);
  let added = 0;
  for (const line of lines) {
    if (line.kind !== 'item') continue;
    const amount = displayAmount(line, factor);
    const quantity = amount.quantity?.slice(0, MAX.quantity) ?? null;
    const unit = amount.unit?.slice(0, MAX.unit) ?? null;
    const note = line.note?.slice(0, MAX.note) ?? null;
    const name = line.name.trim().slice(0, MAX.name);
    if (!name) continue;

    let merged = false;
    for (const item of next) {
      if (
        collapse(item.name) !== collapse(name) ||
        collapse(item.note) !== collapse(note) ||
        unitKey(item.unit) !== unitKey(unit)
      ) {
        continue;
      }
      const sum = sumQuantity(item.quantity, quantity);
      if (sum === undefined || (sum?.length ?? 0) > MAX.quantity) continue;
      item.quantity = sum;
      item.checked = false;
      if (!item.from.includes(from) && item.from.length < FROM_MAX) {
        item.from.push(from);
      }
      merged = true;
      break;
    }
    if (merged) {
      added++;
    } else if (next.length < SHOPPING_LIST_MAX) {
      next.push({
        id: newId(),
        name,
        quantity,
        unit,
        note,
        checked: false,
        from: [from],
      });
      added++;
    }
  }
  return { list: next, added };
}

export function toggleItem(list: ShoppingItem[], id: string): ShoppingItem[] {
  return list.map((item) => (item.id === id ? { ...item, checked: !item.checked } : item));
}

export function removeItem(list: ShoppingItem[], id: string): ShoppingItem[] {
  return list.filter((item) => item.id !== id);
}

export function clearTicked(list: ShoppingItem[]): ShoppingItem[] {
  return list.filter((item) => !item.checked);
}
