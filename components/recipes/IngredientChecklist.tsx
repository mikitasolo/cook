'use client';

import { useEffect, useState } from 'react';
import { cn } from '@/lib/cn';
import { formatAmount } from '@/lib/recipes/format';
import type { IngredientLine } from '@/lib/recipes/types';

/**
 * Ingredients to tick off while cooking. Ticks help in the kitchen and are
 * never saved to the database. With a `storageKey` they are also kept in this
 * browser (localStorage), so the recipe page and cook mode share them.
 */
export function IngredientChecklist({
  lines,
  storageKey,
}: {
  lines: IngredientLine[];
  storageKey?: string;
}) {
  const [checked, setChecked] = useState<Set<string>>(new Set());
  useEffect(() => {
    if (!storageKey) return;
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(storageKey) ?? '[]');
      // eslint-disable-next-line react-hooks/set-state-in-effect -- browser-only storage, read after hydration to match the server render
      if (Array.isArray(saved)) setChecked(new Set(saved.filter((id) => typeof id === 'string')));
    } catch {
      // Storage blocked or unreadable: ticks just start empty.
    }
  }, [storageKey]);
  const toggle = (id: string) => {
    const next = new Set(checked);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setChecked(next);
    if (!storageKey) return;
    try {
      localStorage.setItem(storageKey, JSON.stringify([...next]));
    } catch {
      // Storage full or blocked: the ticks still work on this screen.
    }
  };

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
