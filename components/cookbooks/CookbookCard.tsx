'use client';

import Link from 'next/link';
import type { Route } from 'next';
import { cn } from '@/lib/cn';
import type { CookbookSummary } from '@/lib/cookbooks';
import { coverClass } from '@/lib/coverHue';
import { useT } from '@/lib/i18n/client';

/**
 * A cookbook as a small cloth-bound book on a shelf: portrait cover in one of
 * six cloth colours, a darker stitched spine, the title in serif.
 *
 * Accessible-card pattern: only the title is the link (stretched over the
 * card by its ::after), so the link's name is exactly its text and the meta
 * line is read after it, not inside it.
 *
 * `unread`: someone else did something there since you last opened it
 * (lib/activity/unread.ts): a paprika dot on the cover, and the same said in
 * words after the meta line for screen readers.
 */
export function CookbookCard({
  cookbook,
  unread = false,
}: {
  cookbook: CookbookSummary;
  unread?: boolean;
}) {
  const t = useT();
  const meta = [
    t('cookbook.recipes', { count: cookbook.recipeCount }),
    cookbook.role !== 'owner' &&
      cookbook.ownerName &&
      t('cookbook.from', { name: cookbook.ownerName }),
    cookbook.role !== 'owner' && t(`role.${cookbook.role}`),
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <div
      className={cn(
        'group relative flex aspect-[3/4] flex-col justify-end overflow-hidden rounded-l-sm rounded-r-lg',
        'py-4 pr-4 pl-7 sm:py-5 sm:pr-5 sm:pl-9',
        'shadow-card transition-[transform,box-shadow] duration-200 focus-within:shadow-pop hover:-translate-y-0.5 hover:shadow-pop',
        coverClass(cookbook.id)
      )}
    >
      <span aria-hidden className="absolute inset-y-0 left-0 w-3 bg-ink/10 sm:w-4" />
      <span
        aria-hidden
        className="absolute inset-y-3 left-4 border-l border-dashed border-ink/15 sm:left-5"
      />
      <h3 className="font-serif text-lg leading-tight font-semibold [overflow-wrap:break-word] text-ink sm:text-xl">
        <Link
          href={`/cookbooks/${cookbook.id}` as Route}
          className="outline-hidden after:absolute after:inset-0 after:rounded-l-sm after:rounded-r-lg focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-ring"
        >
          {cookbook.name}
        </Link>
      </h3>
      <p className="mt-1.5 text-xs text-muted sm:text-sm">{meta}</p>
      {unread && (
        <>
          <span
            aria-hidden
            data-testid="unread-dot"
            className="absolute top-3 right-3 size-2.5 rounded-full bg-accent ring-2 ring-surface sm:top-4 sm:right-4 sm:size-3"
          />
          <p className="sr-only">{t('cookbook.unread')}</p>
        </>
      )}
    </div>
  );
}
