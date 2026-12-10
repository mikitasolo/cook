'use client';

import { Minus, Plus } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { IconButton } from '@/components/ui/IconButton';
import { Select } from '@/components/ui/Select';
import { plural } from '@/lib/plural';
import { LIMITS } from '@/lib/recipes/types';
import { isConvertible, scaleFactor, type UnitSystem } from '@/lib/recipes/scale';
import type { IngredientLine } from '@/lib/recipes/types';
import { AddToShoppingList } from './AddToShoppingList';
import { IngredientChecklist } from './IngredientChecklist';

const SYSTEMS: UnitSystem[] = ['original', 'metric', 'us'];

/** "Servings" with – and +, a reset when it differs from the recipe's own. */
export function ServingsStepper({
  value,
  base,
  onChange,
}: {
  value: number;
  base: number;
  onChange: (servings: number) => void;
}) {
  const labelId = useId();
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <span id={labelId} className="text-sm font-medium">
        Servings
      </span>
      <div role="group" aria-labelledby={labelId} className="flex items-center gap-1">
        <IconButton
          icon={Minus}
          label="Fewer servings"
          variant="secondary"
          disabled={value <= 1}
          onClick={() => onChange(value - 1)}
        />
        <output
          aria-live="polite"
          className="min-w-10 text-center font-serif text-xl font-semibold"
        >
          {value}
        </output>
        <IconButton
          icon={Plus}
          label="More servings"
          variant="secondary"
          disabled={value >= LIMITS.servings}
          onClick={() => onChange(value + 1)}
        />
      </div>
      {value !== base && (
        <Button variant="ghost" size="sm" onClick={() => onChange(base)}>
          Back to {base}
        </Button>
      )}
    </div>
  );
}

interface Saved {
  servings?: number;
  /** The recipe's own servings when this was saved: a changed recipe drops the old count. */
  base?: number | null;
  system?: UnitSystem;
}

/**
 * The ingredient list with a servings stepper and a unit-system choice. What
 * you pick only changes what's shown (and is remembered in this browser, so
 * the recipe page and cook mode agree); the recipe itself is never changed.
 */
export function ScaledIngredients({
  recipeId,
  baseServings,
  lines,
  tickKey,
  shopping,
}: {
  recipeId: string;
  /** The servings the recipe is written for; the stepper is hidden without it. */
  baseServings: number | null;
  lines: IngredientLine[];
  tickKey?: string;
  /** The recipe's title: when given, the list offers "Add to shopping list". */
  shopping?: { userId: string; title: string };
}) {
  const storageKey = `cook:scale:${recipeId}`;
  const [servings, setServings] = useState<number | null>(baseServings);
  const [system, setSystem] = useState<UnitSystem>('original');

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) ?? 'null') as Saved | null;
      /* eslint-disable react-hooks/set-state-in-effect -- browser-only storage, read after hydration to match the server render */
      if (
        saved &&
        Number.isInteger(saved.servings) &&
        baseServings != null &&
        saved.base === baseServings
      ) {
        const n = saved.servings as number;
        if (n >= 1 && n <= LIMITS.servings) setServings(n);
      }
      if (saved?.system && SYSTEMS.includes(saved.system)) setSystem(saved.system);
      /* eslint-enable react-hooks/set-state-in-effect */
    } catch {
      // Storage blocked or unreadable: start from the recipe as written.
    }
  }, [storageKey, baseServings]);

  const save = (next: Saved) => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      // Storage full or blocked: the choice still works on this screen.
    }
  };
  const changeServings = (n: number) => {
    setServings(n);
    save({ servings: n, base: baseServings, system });
  };
  const changeSystem = (next: UnitSystem) => {
    setSystem(next);
    save({ servings: servings ?? undefined, base: baseServings, system: next });
  };

  const canConvert = lines.some((line) => line.kind === 'item' && isConvertible(line));
  const factor = scaleFactor(servings, baseServings);

  return (
    <div>
      {(baseServings != null || canConvert) && (
        <div className="mb-5 flex flex-col gap-3 rounded-xl border border-line bg-surface p-3 print:hidden">
          {baseServings != null && servings != null && (
            <ServingsStepper value={servings} base={baseServings} onChange={changeServings} />
          )}
          {canConvert && (
            <label className="flex items-center gap-3 text-sm font-medium">
              Units
              <Select
                value={system}
                onChange={(e) => changeSystem(e.target.value as UnitSystem)}
                className="h-10 min-w-0 flex-1"
              >
                <option value="original">As written</option>
                <option value="metric">Metric</option>
                <option value="us">US (cups, oz)</option>
              </Select>
            </label>
          )}
        </div>
      )}
      {(servings != null || system !== 'original') && (
        <p className="mb-3 hidden text-sm text-muted print:block">
          {[
            servings != null ? `Serves ${plural(servings, 'person', 'people')}` : '',
            system === 'metric' ? 'metric units' : system === 'us' ? 'US units' : '',
          ]
            .filter(Boolean)
            .join(', ')}
        </p>
      )}
      <IngredientChecklist lines={lines} storageKey={tickKey} factor={factor} system={system} />
      {shopping && (
        <AddToShoppingList
          userId={shopping.userId}
          recipeTitle={shopping.title}
          lines={lines}
          factor={factor}
        />
      )}
    </div>
  );
}
