'use client';

import { Check, ChefHat, ShoppingBasket, X } from 'lucide-react';
import type { Route } from 'next';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, useSyncExternalStore } from 'react';
import {
  cookFromPlanAction,
  removeFromPlanAction,
  type PlanResult,
} from '@/app/(app)/plan/actions';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { IconButton } from '@/components/ui/IconButton';
import { useToast } from '@/components/ui/Toast';
import { todayIn, type CalendarDate } from '@/lib/calendarDate';
import { useLocale, useT } from '@/lib/i18n/client';
import { addPlanToList } from '@/lib/mealPlan/shopping';
import type { PlanEntry } from '@/lib/mealPlan/types';
import { formatDayMonth, formatWeekday, weekStart } from '@/lib/mealPlan/week';
import { useShoppingList } from '@/lib/useShoppingList';

const noop = () => () => {};

/**
 * Today where the viewer is. The server, not knowing their time zone, renders
 * the UTC day; the browser swaps in its own after hydration.
 */
function useToday(): CalendarDate {
  return useSyncExternalStore(
    noop,
    () => todayIn(),
    () => todayIn('UTC')
  );
}

/**
 * The caller's own plan for one week, a day at a time: each planned recipe
 * links to itself, can be marked cooked on or after its day (one tap makes
 * the cook log entry) and taken off the plan. The whole week's ingredients go
 * to this browser's shopping list in one go.
 */
export function MealPlanWeek({
  userId,
  days,
  entries,
  followToday = false,
}: {
  userId: string;
  days: CalendarDate[];
  entries: PlanEntry[];
  /** No week was asked for: show the viewer's current week. */
  followToday?: boolean;
}) {
  const t = useT();
  const locale = useLocale();
  const intlLocale = locale === 'en' ? 'en-GB' : locale;
  const today = useToday();
  const router = useRouter();
  const { showToast } = useToast();
  const { update } = useShoppingList(userId);
  // With no `?week=`, the server showed its UTC week; near midnight the
  // viewer's own week can differ, so move to it.
  useEffect(() => {
    if (!followToday) return;
    const local = weekStart(today);
    if (local !== days[0]) router.replace(`/plan?week=${local}` as Route);
  }, [followToday, today, days, router]);
  // Entries with a save in flight: their buttons wait for it.
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set());

  async function run(entryId: string, action: () => Promise<PlanResult>, done: string) {
    if (busy.has(entryId)) return;
    setBusy((current) => new Set(current).add(entryId));
    try {
      const result = await action();
      if (result.ok) {
        showToast('already' in result && result.already ? t('plan.alreadyLogged') : done);
        router.refresh();
      } else {
        showToast(result.error, { tone: 'error' });
        router.refresh();
      }
    } catch {
      showToast(t('plan.error.network'), { tone: 'error' });
    } finally {
      setBusy((current) => {
        const next = new Set(current);
        next.delete(entryId);
        return next;
      });
    }
  }

  // What's left to cook: a recipe already cooked needs no more shopping.
  const toCook = entries.filter((entry) => !entry.cooked);

  const addWeekToList = () => {
    let count = 0;
    const saved = update((list) => {
      const result = addPlanToList(list, toCook);
      count = result.added;
      return result.list;
    });
    if (!saved) {
      showToast(t('plan.listNotSaved'), { tone: 'error' });
      return;
    }
    const hasItems = toCook.some((entry) => entry.ingredients.some((l) => l.kind === 'item'));
    showToast(
      count > 0
        ? t('plan.addedToList', { count })
        : hasItems
          ? t('plan.listFull')
          : t('plan.noIngredients'),
      count > 0
        ? { action: { label: t('plan.viewList'), onClick: () => router.push('/shopping-list') } }
        : { tone: 'error' }
    );
  };

  return (
    <div>
      {toCook.length > 0 && (
        <Button
          variant="secondary"
          size="md"
          icon={ShoppingBasket}
          onClick={addWeekToList}
          // A long label wraps inside the screen instead of running past its edge.
          className="mb-6 h-auto! min-h-10 max-w-full py-2 text-left whitespace-normal! [&_svg]:shrink-0"
        >
          {t('plan.addWeekToList')}
        </Button>
      )}
      <ol className="divide-y divide-line rounded-xl border border-line bg-surface">
        {days.map((day) => {
          const planned = entries.filter((entry) => entry.day === day);
          const weekday = formatWeekday(day, intlLocale);
          const isToday = day === today;
          const headingId = `day-${day}`;
          return (
            <li
              key={day}
              aria-labelledby={headingId}
              aria-current={isToday ? 'date' : undefined}
              className="px-4 py-4 sm:px-5"
            >
              <h2 id={headingId} className="flex flex-wrap items-baseline gap-x-2 text-lg">
                <span className="capitalize">{weekday}</span>
                <time dateTime={day} className="font-sans text-sm font-normal text-muted">
                  {formatDayMonth(day, intlLocale)}
                </time>
                {isToday && (
                  <span className="rounded-full bg-accent-soft px-2 py-0.5 font-sans text-xs font-medium text-accent">
                    {t('plan.today')}
                  </span>
                )}
              </h2>
              {planned.length === 0 ? (
                <p className="mt-1 text-sm text-muted">{t('plan.nothingPlanned')}</p>
              ) : (
                <ul className="mt-2 space-y-2">
                  {planned.map((entry) => {
                    const pending = busy.has(entry.id);
                    const canCook = !entry.cooked && day <= today;
                    return (
                      <li
                        key={entry.id}
                        className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-line px-3 py-2"
                      >
                        <div className="min-w-0 flex-1">
                          <Link
                            href={`/recipes/${entry.recipeId}` as Route}
                            className="font-medium [overflow-wrap:anywhere] underline-offset-4 hover:underline"
                          >
                            {entry.title}
                          </Link>
                          <p className="text-sm text-muted">
                            {t('plan.from', { name: entry.cookbookName })}
                          </p>
                        </div>
                        {entry.cooked && (
                          <span className="inline-flex items-center gap-1 text-sm font-medium text-success">
                            <Icon icon={Check} size="sm" />
                            {t('plan.cooked')}
                          </span>
                        )}
                        {canCook && (
                          <Button
                            variant="secondary"
                            size="sm"
                            icon={ChefHat}
                            pending={pending}
                            aria-label={t('plan.markCookedLabel', {
                              title: entry.title,
                              day: weekday,
                            })}
                            onClick={() =>
                              void run(
                                entry.id,
                                () => cookFromPlanAction(entry.id),
                                t('plan.loggedToast')
                              )
                            }
                          >
                            {pending ? t('plan.markingCooked') : t('plan.markCooked')}
                          </Button>
                        )}
                        <IconButton
                          icon={X}
                          size="sm"
                          label={t('plan.remove', { title: entry.title, day: weekday })}
                          disabled={pending}
                          onClick={() =>
                            void run(
                              entry.id,
                              () => removeFromPlanAction(entry.id),
                              t('plan.removedToast')
                            )
                          }
                        />
                      </li>
                    );
                  })}
                </ul>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
