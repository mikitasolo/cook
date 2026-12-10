import type { IngredientLine } from '@/lib/recipes/types';
import { addRecipeToList, type ShoppingItem } from '@/lib/shoppingList';

/**
 * Puts every planned recipe's ingredients on the shopping list, once per time
 * it's planned (cooking it twice needs twice the food), at the recipe's own
 * servings. Merging and the list's cap are `addRecipeToList`'s.
 */
export function addPlanToList(
  list: ShoppingItem[],
  planned: { title: string; ingredients: IngredientLine[] }[]
): { list: ShoppingItem[]; added: number } {
  let next = list;
  let added = 0;
  for (const recipe of planned) {
    const result = addRecipeToList(next, recipe.title, recipe.ingredients, 1);
    next = result.list;
    added += result.added;
  }
  return { list: next, added };
}
