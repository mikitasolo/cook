'use client';

import { ShoppingBasket } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Toast';
import { plural } from '@/lib/plural';
import type { IngredientLine } from '@/lib/recipes/types';
import { addRecipeToList } from '@/lib/shoppingList';
import { useShoppingList } from '@/lib/useShoppingList';

/** Puts the ingredients as shown (at the chosen servings) on this browser's shopping list. */
export function AddToShoppingList({
  recipeTitle,
  lines,
  factor,
}: {
  recipeTitle: string;
  lines: IngredientLine[];
  /** The servings multiplier currently shown. */
  factor: number;
}) {
  const router = useRouter();
  const { showToast } = useToast();
  const { update } = useShoppingList();

  const add = () => {
    let count = 0;
    const saved = update((list) => {
      const result = addRecipeToList(list, recipeTitle, lines, factor);
      count = result.added;
      return result.list;
    });
    if (!saved) {
      showToast("Couldn't save the list in this browser.", { tone: 'error' });
      return;
    }
    showToast(
      count > 0
        ? `Added ${plural(count, 'ingredient')} to your shopping list`
        : 'The shopping list is full',
      count > 0
        ? { action: { label: 'View list', onClick: () => router.push('/shopping-list') } }
        : { tone: 'error' }
    );
  };

  return (
    <Button
      variant="secondary"
      size="md"
      icon={ShoppingBasket}
      onClick={add}
      className="mt-5 print:hidden"
    >
      Add to shopping list
    </Button>
  );
}
