'use client';

import { ShoppingBasket, X } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { Button, buttonClassName } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { IconButton } from '@/components/ui/IconButton';
import { Skeleton } from '@/components/ui/Skeleton';
import { cn } from '@/lib/cn';
import { plural } from '@/lib/plural';
import { joinAmount } from '@/lib/recipes/scale';
import { clearTicked, removeItem, toggleItem, type ShoppingItem } from '@/lib/shoppingList';
import { useShoppingList } from '@/lib/useShoppingList';

function Row({
  item,
  onToggle,
  onRemove,
}: {
  item: ShoppingItem;
  onToggle: () => void;
  onRemove: () => void;
}) {
  const amount = joinAmount({ quantity: item.quantity, unit: item.unit });
  return (
    <li className="flex items-start gap-1">
      <label className="-mx-2 flex min-h-10 flex-1 cursor-pointer items-baseline gap-3 rounded-md px-2 py-1.5 hover:bg-surface-2">
        <input
          type="checkbox"
          checked={item.checked}
          onChange={onToggle}
          className="size-4.5 shrink-0 translate-y-0.5 accent-accent"
        />
        <span className="min-w-0 [overflow-wrap:break-word]">
          <span className={cn('text-lg leading-7', item.checked && 'text-muted line-through')}>
            {amount && <span className="font-semibold">{amount} </span>}
            {item.name}
            {item.note && <span className="text-muted">, {item.note}</span>}
          </span>
          {item.from.length > 0 && (
            <span className="block text-sm text-muted">{item.from.join(', ')}</span>
          )}
        </span>
      </label>
      <IconButton icon={X} label={`Remove ${item.name}`} variant="ghost" onClick={onRemove} />
    </li>
  );
}

/** This browser's shopping list: tick things off in the shop, clear what's done. */
export function ShoppingList({ userId }: { userId: string }) {
  const { list, update } = useShoppingList(userId);
  const [confirmClear, setConfirmClear] = useState(false);

  if (list === null) {
    return (
      <div className="mt-8 space-y-3" aria-hidden>
        <Skeleton className="h-8 w-2/3" />
        <Skeleton className="h-8 w-1/2" />
        <Skeleton className="h-8 w-3/5" />
      </div>
    );
  }

  if (list.length === 0) {
    return (
      <EmptyState
        icon={ShoppingBasket}
        title="Nothing on your list yet"
        className="mt-8"
        actions={
          <Link href="/" className={buttonClassName({ variant: 'secondary', size: 'lg' })}>
            Find a recipe
          </Link>
        }
      >
        Open a recipe and choose “Add to shopping list” to put its ingredients here.
      </EmptyState>
    );
  }

  const todo = list.filter((item) => !item.checked);
  const done = list.filter((item) => item.checked);
  const rows = (items: ShoppingItem[]) => (
    <ul className="space-y-1">
      {items.map((item) => (
        <Row
          key={item.id}
          item={item}
          onToggle={() => update((l) => toggleItem(l, item.id))}
          onRemove={() => update((l) => removeItem(l, item.id))}
        />
      ))}
    </ul>
  );

  return (
    <div className="mt-8">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted" aria-live="polite">
          {todo.length === 0 ? 'All ticked off' : `${plural(todo.length, 'thing')} to buy`}
        </p>
        <div className="flex gap-3">
          <Button
            variant="secondary"
            size="sm"
            disabled={done.length === 0}
            onClick={() => update(clearTicked)}
          >
            Clear ticked
          </Button>
          <Button variant="danger-soft" size="sm" onClick={() => setConfirmClear(true)}>
            Clear all
          </Button>
        </div>
      </div>

      {todo.length > 0 && rows(todo)}
      {done.length > 0 && (
        <section aria-labelledby="in-basket" className={cn(todo.length > 0 && 'mt-8')}>
          <h2 id="in-basket" className="mb-2 text-xl">
            In the basket
          </h2>
          {rows(done)}
        </section>
      )}

      <Dialog
        open={confirmClear}
        onClose={() => setConfirmClear(false)}
        title="Clear the whole list?"
        description="Every ingredient is removed from your shopping list. This can't be undone."
        footer={
          <>
            <Button variant="ghost" autoFocus onClick={() => setConfirmClear(false)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                update(() => []);
                setConfirmClear(false);
              }}
            >
              Clear all
            </Button>
          </>
        }
      />
    </div>
  );
}
