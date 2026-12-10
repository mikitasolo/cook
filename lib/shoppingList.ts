import { z } from 'zod';
import { displayAmount, formatNumber, parseQuantity } from './recipes/scale';
import type { IngredientLine } from './recipes/types';

/**
 * The shopping list: pure logic. The list lives in this browser only
 * (localStorage, see `useShoppingList`), so nothing here touches the database.
 * Merging is conservative: two lines become one only when they are the same
 * ingredient in the same unit and both amounts are numbers we read with
 * confidence. Everything else stays a separate line, so a guess never loses
 * text.
 */

/** One list per signed-in person, so a shared browser never shows someone else's. */
export const shoppingListKey = (userId: string) => `cook:shopping-list:${userId}`;
/** A cap that keeps the stored list a reasonable size. */
export const SHOPPING_LIST_MAX = 300;

const FROM_MAX = 30;
const text = (max: number) => z.string().max(max);

export const shoppingItemSchema = z.object({
  id: text(40).min(1),
  name: text(200).min(1),
  quantity: text(20).nullable(),
  unit: text(30).nullable(),
  note: text(200).nullable(),
  checked: z.boolean(),
  /** Titles of the recipes this line came from. */
  from: z.array(text(120)).max(FROM_MAX),
});

export type ShoppingItem = z.infer<typeof shoppingItemSchema>;

/** The stored text as a list; anything unreadable is an empty list. */
export function parseShoppingList(raw: string | null | undefined): ShoppingItem[] {
  if (!raw) return [];
  try {
    const data: unknown = JSON.parse(raw);
    if (!Array.isArray(data)) return [];
    // One bad line is dropped, never the whole list.
    return data.slice(0, SHOPPING_LIST_MAX).flatMap((entry) => {
      const parsed = shoppingItemSchema.safeParse(entry);
      return parsed.success ? [parsed.data] : [];
    });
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
 * more to buy. The list stops growing at `SHOPPING_LIST_MAX` lines.
 */
export function addRecipeToList(
  list: ShoppingItem[],
  recipeTitle: string,
  lines: IngredientLine[],
  factor = 1
): { list: ShoppingItem[]; added: number } {
  const next = list.map((item) => ({ ...item, from: [...item.from] }));
  let added = 0;
  for (const line of lines) {
    if (line.kind !== 'item') continue;
    const amount = displayAmount(line, factor);
    const quantity = amount.quantity ?? null;
    const unit = amount.unit ?? null;
    const note = line.note ?? null;
    const name = line.name.trim();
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
      if (sum === undefined) continue;
      item.quantity = sum;
      item.checked = false;
      if (!item.from.includes(recipeTitle) && item.from.length < FROM_MAX) {
        item.from.push(recipeTitle);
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
        from: [recipeTitle],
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
