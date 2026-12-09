'use client';

import { useState } from 'react';
import { cn } from '@/lib/cn';
import { formatAmount } from '@/lib/recipes/format';
import type { IngredientLine } from '@/lib/recipes/types';

/**
 * Ingredients to tick off while cooking. Ticks live only on this screen: they
 * help in the kitchen and aren't saved.
 */
export function IngredientChecklist({ lines }: { lines: IngredientLine[] }) {
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const toggle = (id: string) =>
    setChecked((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <ul className="space-y-1">
      {lines.map((line) =>
        line.kind === 'section' ? (
          <li key={line.id} className="pt-4 pb-1 font-serif text-lg font-semibold first:pt-0">
            {line.title}
          </li>
        ) : (
          <li key={line.id}>
            <label className="-mx-2 flex cursor-pointer items-baseline gap-3 rounded-md px-2 py-1.5 hover:bg-surface-2">
              <input
                type="checkbox"
                checked={checked.has(line.id)}
                onChange={() => toggle(line.id)}
                className="size-4.5 shrink-0 translate-y-0.5 accent-accent"
              />
              <span
                className={cn(
                  'text-lg leading-7',
                  checked.has(line.id) && 'text-muted line-through'
                )}
              >
                {formatAmount(line) && <span className="font-semibold">{formatAmount(line)} </span>}
                {line.name}
                {line.note && <span className="text-muted">, {line.note}</span>}
              </span>
            </label>
          </li>
        )
      )}
    </ul>
  );
}
