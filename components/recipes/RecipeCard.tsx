import { Clock } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import type { Route } from 'next';
import { Icon } from '@/components/ui/Icon';
import { RatingBadge } from '@/components/ui/StarRating';
import { formatCalendarDate } from '@/lib/calendarDate';
import { cn } from '@/lib/cn';
import { coverClass } from '@/lib/coverHue';
import { tEn, type Translate } from '@/lib/i18n/translate';
import type { RecipeSummary } from '@/lib/recipes/data';
import { formatMinutes, totalMinutes } from '@/lib/recipes/format';

/**
 * A recipe in a cookbook's grid: its cover photo, or until it has one a warm
 * tile with the dish's initial, never a grey box. Only the title is
 * the link, stretched over the card (see CookbookCard).
 */
export function RecipeCard({
  recipe,
  currentYear,
  t = tEn,
}: {
  recipe: RecipeSummary;
  currentYear?: number;
  t?: Translate;
}) {
  const total = totalMinutes(recipe.prepMinutes, recipe.cookMinutes);
  const initial = Array.from(recipe.title.trim())[0]?.toLocaleUpperCase() ?? '';

  return (
    <div className="group relative flex flex-col overflow-hidden rounded-xl border border-line bg-surface shadow-card transition-shadow duration-200 focus-within:shadow-pop hover:shadow-pop">
      <div
        aria-hidden
        className={cn(
          'relative flex aspect-[4/3] items-center justify-center',
          coverClass(recipe.id)
        )}
      >
        {recipe.cover ? (
          <Image
            src={recipe.cover.url}
            alt=""
            fill
            sizes="(min-width: 1024px) 360px, (min-width: 640px) 50vw, 100vw"
            className="object-cover"
          />
        ) : (
          <span className="font-serif text-6xl font-semibold text-ink/15">{initial}</span>
        )}
      </div>
      <div className="flex flex-1 flex-col p-4">
        <h3 className="text-lg leading-snug [overflow-wrap:break-word]">
          <Link
            href={`/recipes/${recipe.id}` as Route}
            className="outline-hidden after:absolute after:inset-0 after:rounded-xl focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-ring"
          >
            {recipe.title}
          </Link>
        </h3>
        <p className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 pt-2 text-sm text-muted">
          {total != null && (
            <span className="inline-flex items-center gap-1">
              <Icon icon={Clock} size="sm" />
              {formatMinutes(total, t)}
            </span>
          )}
          {recipe.stats.averageRating != null && (
            <RatingBadge rating={recipe.stats.averageRating} count={recipe.stats.ratingCount} />
          )}
          {recipe.stats.lastCookedOn ? (
            <span>
              {t('card.cooked', {
                date: formatCalendarDate(recipe.stats.lastCookedOn, currentYear, t.locale),
              })}
            </span>
          ) : (
            recipe.ingredientCount > 0 && (
              <span>{t('card.ingredients', { count: recipe.ingredientCount })}</span>
            )
          )}
        </p>
      </div>
    </div>
  );
}
