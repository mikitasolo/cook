import { CookingPot, NotebookPen, UserPlus, type LucideIcon } from 'lucide-react';
import type { Route } from 'next';
import Link from 'next/link';
import { Icon } from '@/components/ui/Icon';
import { Stars } from '@/components/ui/StarRating';
import type { ActivityItem } from '@/lib/activity/data';
import { actorLabel } from '@/lib/activity/format';
import { formatCalendarDate } from '@/lib/calendarDate';
import { LocalDay } from './LocalDay';

const ICONS: Record<ActivityItem['kind'], LucideIcon> = {
  recipeAdded: NotebookPen,
  cooked: CookingPot,
  joined: UserPlus,
};

/**
 * A quiet "what's new" list for a shared cookbook: who added, cooked or
 * joined, newest first. The items come from `getCookbookActivity`, which only
 * answers someone who can open the cookbook.
 */
export function ActivityFeed({
  items,
  currentYear,
}: {
  items: ActivityItem[];
  currentYear: number;
}) {
  if (items.length === 0) return null;
  return (
    <section aria-labelledby="activity-heading" className="mt-12 max-w-2xl">
      <h2 id="activity-heading" className="text-xl">
        Recent activity
      </h2>
      <ol className="mt-4 divide-y divide-line">
        {items.map((item) => {
          return (
            <li key={item.key} className="flex items-start gap-3 py-3">
              <span
                aria-hidden
                className="mt-0.5 inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent"
              >
                <Icon icon={ICONS[item.kind]} size="sm" />
              </span>
              <p className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1">
                <span className="[overflow-wrap:break-word]">
                  <span className="font-medium">{actorLabel(item)}</span>{' '}
                  {item.kind === 'joined' ? (
                    'joined the cookbook'
                  ) : (
                    <>
                      {item.kind === 'cooked' ? 'cooked' : 'added'}{' '}
                      <Link
                        href={`/recipes/${item.recipeId}` as Route}
                        className="font-medium text-accent underline-offset-2 hover:underline"
                      >
                        {item.recipeTitle}
                      </Link>
                    </>
                  )}
                </span>
                {item.kind === 'cooked' && item.rating != null && <Stars value={item.rating} />}
                {item.kind === 'cooked' ? (
                  <time dateTime={item.cookedOn} className="text-sm text-muted">
                    {formatCalendarDate(item.cookedOn, currentYear)}
                  </time>
                ) : (
                  <LocalDay at={item.at.toISOString()} currentYear={currentYear} />
                )}
              </p>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
