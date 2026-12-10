import { describe, expect, it } from 'vitest';
import type { IngredientLine } from '@/lib/recipes/types';
import {
  addRecipeToList,
  clearTicked,
  parseShoppingList,
  removeItem,
  toggleItem,
  type ShoppingItem,
} from '@/lib/shoppingList';

let n = 0;
function item(
  name: string,
  quantity: string | null = null,
  unit: string | null = null,
  note: string | null = null
): IngredientLine {
  return { kind: 'item', id: `l${n++}`, name, quantity, unit, note };
}
const add = (list: ShoppingItem[], title: string, lines: IngredientLine[], factor = 1) =>
  addRecipeToList(list, title, lines, factor);

describe('addRecipeToList', () => {
  it('adds each ingredient and skips section headings', () => {
    const { list, added } = add([], 'Pancakes', [
      { kind: 'section', id: 's', title: 'Batter' },
      item('flour', '1', 'cup'),
      item('salt'),
    ]);
    expect(added).toBe(2);
    expect(list.map((i) => [i.name, i.quantity, i.unit, i.from])).toEqual([
      ['flour', '1', 'cup', ['Pancakes']],
      ['salt', null, null, ['Pancakes']],
    ]);
  });

  it('scales amounts by the servings factor', () => {
    const { list } = add([], 'Pancakes', [item('flour', '1', 'cup')], 1.5);
    expect(list[0]).toMatchObject({ quantity: '1½', unit: 'cup' });
  });

  it('merges the same name and unit by adding the amounts', () => {
    const first = add([], 'Pancakes', [item('Flour', '1', 'cup')]).list;
    const { list } = add(first, 'Bread', [item(' flour ', '1/2', 'cups')]);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ quantity: '1½', from: ['Pancakes', 'Bread'] });
  });

  it('adds ranges end to end', () => {
    const first = add([], 'A', [item('onion', '1–2')]).list;
    expect(add(first, 'B', [item('onion', '1')]).list[0].quantity).toBe('2–3');
  });

  it('keeps a comma decimal', () => {
    const first = add([], 'A', [item('milk', '0,5', 'l')]).list;
    expect(add(first, 'B', [item('milk', '1,5', 'l')]).list[0].quantity).toBe('2');
    expect(add(first, 'B', [item('milk', '1,25', 'l')]).list[0].quantity).toBe('1,75');
  });

  it('merges two lines with no amount into one', () => {
    const first = add([], 'A', [item('salt')]).list;
    expect(add(first, 'B', [item('salt')]).list).toHaveLength(1);
  });

  it('keeps lines apart when the unit differs', () => {
    const first = add([], 'A', [item('flour', '200', 'g')]).list;
    expect(add(first, 'B', [item('flour', '1', 'cup')]).list).toHaveLength(2);
    expect(add(first, 'B', [item('flour', '1', 'kg')]).list).toHaveLength(2);
  });

  it('keeps lines apart when the note differs', () => {
    const first = add([], 'A', [item('onion', '1', null, 'chopped')]).list;
    expect(add(first, 'B', [item('onion', '1', null, 'sliced')]).list).toHaveLength(2);
  });

  it('keeps lines apart when an amount is not a number', () => {
    const first = add([], 'A', [item('pepper', 'a pinch')]).list;
    const second = add(first, 'B', [item('pepper', 'a pinch')]).list;
    expect(second.map((i) => i.quantity)).toEqual(['a pinch', 'a pinch']);
    expect(add(first, 'B', [item('pepper', '1')]).list).toHaveLength(2);
    const numbered = add([], 'A', [item('pepper', '1')]).list;
    expect(add(numbered, 'B', [item('pepper')]).list).toHaveLength(2);
  });

  it('unticks a merged line, since there is more to buy', () => {
    const first = add([], 'A', [item('flour', '1', 'cup')]).list;
    const ticked = toggleItem(first, first[0].id);
    expect(add(ticked, 'B', [item('flour', '1', 'cup')]).list[0].checked).toBe(false);
  });

  it('does not change the list it was given', () => {
    const first = add([], 'A', [item('flour', '1', 'cup')]).list;
    add(first, 'B', [item('flour', '1', 'cup')]);
    expect(first[0]).toMatchObject({ quantity: '1', from: ['A'] });
  });

  it('stops adding recipe titles at the cap so the saved line stays readable', () => {
    let list: ShoppingItem[] = [];
    for (let i = 0; i < 35; i++) list = add(list, `Recipe ${i}`, [item('salt')]).list;
    expect(list[0].from).toHaveLength(30);
    expect(parseShoppingList(JSON.stringify(list))).toEqual(list);
  });

  it('stops at the cap and says how many it took', () => {
    const many = Array.from({ length: 310 }, (_, i) => item(`thing ${i}`));
    const { list, added } = add([], 'A', many);
    expect(list).toHaveLength(300);
    expect(added).toBe(300);
  });
});

describe('list edits', () => {
  const base = add([], 'A', [item('a'), item('b'), item('c')]).list;
  it('toggles, removes and clears ticked', () => {
    const ticked = toggleItem(toggleItem(base, base[0].id), base[1].id);
    expect(ticked.filter((i) => i.checked).map((i) => i.name)).toEqual(['a', 'b']);
    expect(clearTicked(ticked).map((i) => i.name)).toEqual(['c']);
    expect(removeItem(base, base[2].id).map((i) => i.name)).toEqual(['a', 'b']);
    expect(toggleItem(toggleItem(base, base[0].id), base[0].id)).toEqual(base);
  });
});

describe('parseShoppingList', () => {
  it('reads what was saved', () => {
    const { list } = add([], 'A', [item('a', '1')]);
    expect(parseShoppingList(JSON.stringify(list))).toEqual(list);
  });
  it('drops one bad line, not the whole list', () => {
    const { list } = add([], 'A', [item('a', '1')]);
    expect(parseShoppingList(JSON.stringify([{ id: 1 }, ...list]))).toEqual(list);
  });
  it('treats anything unreadable as an empty list', () => {
    expect(parseShoppingList(null)).toEqual([]);
    expect(parseShoppingList('not json')).toEqual([]);
    expect(parseShoppingList('{"a":1}')).toEqual([]);
    expect(parseShoppingList('[{"id":1}]')).toEqual([]);
  });
});
