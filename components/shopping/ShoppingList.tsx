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
import { useT } from '@/lib/i18n/client';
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
  const t = useT();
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
      <IconButton
        icon={X}
        label={t('shopping.remove', { name: item.name })}
        variant="ghost"
        onClick={onRemove}
      />
    </li>
  );
}

/**
 * The person's shopping list, saved to their account: tick things off in the
 * shop, clear what's done. Edits show at once and save in the background.
 */
export function ShoppingList({ userId }: { userId: string }) {
  const t = useT();
  const { list, status, saveFailed, update, retry } = useShoppingList(userId);
  const [confirmClear, setConfirmClear] = useState(false);

  if (status === 'failed') {
    return (
      <div className="mt-8">
        <p role="alert" className="text-lg">
          {t('shopping.loadFailed')}
        </p>
        <Button variant="secondary" size="md" className="mt-4" onClick={() => void retry()}>
          {t('shopping.retry')}
        </Button>
      </div>
    );
  }

  if (list === null) {
    return (
      <div className="mt-8 space-y-3" aria-hidden>
        <Skeleton className="h-8 w-2/3" />
        <Skeleton className="h-8 w-1/2" />
        <Skeleton className="h-8 w-3/5" />
      </div>
    );
  }

  const failedNote = saveFailed && (
    <p role="alert" className="mt-6 text-sm font-medium text-danger">
      {t('shopping.saveFailed')}
    </p>
  );

  if (list.length === 0) {
    return (
      <>
        {failedNote}
        <EmptyState
          icon={ShoppingBasket}
          title={t('shopping.emptyTitle')}
          className="mt-8"
          actions={
            <Link href="/" className={buttonClassName({ variant: 'secondary', size: 'lg' })}>
              {t('shopping.findRecipe')}
            </Link>
          }
        >
          {t('shopping.emptyBody')}
        </EmptyState>
      </>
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
    <>
      {failedNote}
      <div className="mt-8">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted" aria-live="polite">
            {todo.length === 0
              ? t('shopping.allTicked')
              : t('shopping.toBuy', { count: todo.length })}
          </p>
          <div className="flex gap-3">
            <Button
              variant="secondary"
              size="sm"
              disabled={done.length === 0}
              onClick={() => update(clearTicked)}
            >
              {t('shopping.clearTicked')}
            </Button>
            <Button variant="danger-soft" size="sm" onClick={() => setConfirmClear(true)}>
              {t('shopping.clearAll')}
            </Button>
          </div>
        </div>

        {todo.length > 0 && rows(todo)}
        {done.length > 0 && (
          <section aria-labelledby="in-basket" className={cn(todo.length > 0 && 'mt-8')}>
            <h2 id="in-basket" className="mb-2 text-xl">
              {t('shopping.inBasket')}
            </h2>
            {rows(done)}
          </section>
        )}

        <Dialog
          open={confirmClear}
          onClose={() => setConfirmClear(false)}
          title={t('shopping.clearTitle')}
          description={t('shopping.clearBody')}
          footer={
            <>
              <Button variant="ghost" autoFocus onClick={() => setConfirmClear(false)}>
                {t('shopping.cancel')}
              </Button>
              <Button
                variant="danger"
                onClick={() => {
                  update(() => []);
                  setConfirmClear(false);
                }}
              >
                {t('shopping.clearAll')}
              </Button>
            </>
          }
        />
      </div>
    </>
  );
}
