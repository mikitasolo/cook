'use client';

import { ShoppingBasket } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Toast';
import { useT } from '@/lib/i18n/client';
import type { IngredientLine } from '@/lib/recipes/types';
import { addRecipeToList } from '@/lib/shoppingList';
import { useShoppingList } from '@/lib/useShoppingList';

/** Puts the ingredients as shown (at the chosen servings) on the person's shopping list. */
export function AddToShoppingList({
  userId,
  recipeTitle,
  lines,
  factor,
}: {
  userId: string;
  recipeTitle: string;
  lines: IngredientLine[];
  /** The servings multiplier currently shown. */
  factor: number;
}) {
  const t = useT();
  const router = useRouter();
  const { showToast } = useToast();
  const { apply } = useShoppingList(userId);
  const [adding, setAdding] = useState(false);

  const add = async () => {
    setAdding(true);
    // Set each time the change runs (again, if another device's edit came first).
    let count = 0;
    const saved = await apply((list) => {
      const result = addRecipeToList(list, recipeTitle, lines, factor);
      count = result.added;
      return result.list;
    });
    setAdding(false);
    if (!saved) {
      showToast(t('shopping.notSaved'), { tone: 'error' });
      return;
    }
    showToast(
      count > 0
        ? t('shopping.added', { count })
        : lines.some((line) => line.kind === 'item')
          ? t('shopping.full')
          : t('shopping.noIngredients'),
      count > 0
        ? {
            action: { label: t('shopping.viewList'), onClick: () => router.push('/shopping-list') },
          }
        : { tone: 'error' }
    );
  };

  return (
    <Button
      variant="secondary"
      size="md"
      icon={ShoppingBasket}
      onClick={() => void add()}
      pending={adding}
      className="mt-5 print:hidden"
    >
      {adding ? t('shopping.adding') : t('shopping.add')}
    </Button>
  );
}
