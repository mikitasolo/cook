import Link from 'next/link';
import type { Route } from 'next';
import { cn } from '@/lib/cn';
import type { CookbookSummary } from '@/lib/cookbooks';
import { coverClass } from '@/lib/coverHue';
import { roleLabel } from '@/lib/roleLabel';

/**
 * A cookbook as a small cloth-bound book on a shelf: portrait cover in one of
 * six cloth colours, a darker stitched spine, the title in serif.
 */
export function CookbookCard({ cookbook }: { cookbook: CookbookSummary }) {
  const meta =
    cookbook.role === 'owner'
      ? null
      : [cookbook.ownerName && `From ${cookbook.ownerName}`, roleLabel(cookbook.role)]
          .filter(Boolean)
          .join(' · ');

  return (
    <Link
      href={`/cookbooks/${cookbook.id}` as Route}
      className={cn(
        'group relative flex aspect-[3/4] flex-col justify-end overflow-hidden rounded-l-sm rounded-r-lg',
        'py-4 pr-4 pl-7 sm:py-5 sm:pr-5 sm:pl-9',
        'shadow-card transition-[transform,box-shadow] duration-200 hover:-translate-y-0.5 hover:shadow-pop',
        coverClass(cookbook.id)
      )}
    >
      <span aria-hidden className="absolute inset-y-0 left-0 w-3 bg-ink/10 sm:w-4" />
      <span
        aria-hidden
        className="absolute inset-y-3 left-4 border-l border-dashed border-ink/15 sm:left-5"
      />
      <span className="font-serif text-lg leading-tight font-semibold [overflow-wrap:anywhere] text-ink sm:text-xl">
        {cookbook.name}
      </span>
      {meta && <span className="mt-1.5 text-xs text-muted sm:text-sm">{meta}</span>}
    </Link>
  );
}
