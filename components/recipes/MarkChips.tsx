import { Bookmark, Heart } from 'lucide-react';
import Link from 'next/link';
import type { Route } from 'next';
import { Icon } from '@/components/ui/Icon';
import type { RecipeMarkKind } from '@/db/schema';
import { cn } from '@/lib/cn';

export const MARK_FILTERS = [
  { kind: 'favorite', label: 'Favorites', icon: Heart },
  { kind: 'want', label: 'Want to cook', icon: Bookmark },
] as const satisfies readonly { kind: RecipeMarkKind; label: string; icon: unknown }[];

/**
 * "Favorites" / "Want to cook" as links that filter by the viewer's own marks
 * (`?mark=`), keeping the page's other parameters. The active one links back.
 */
export function MarkChips({
  path,
  keep = {},
  active,
}: {
  path: string;
  keep?: Record<string, string | null | undefined>;
  active: RecipeMarkKind | null;
}) {
  const href = (mark: RecipeMarkKind | null) => {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(keep)) if (value) params.set(key, value);
    if (mark) params.set('mark', mark);
    const query = params.toString();
    return `${path}${query ? `?${query}` : ''}` as Route;
  };
  return (
    <nav aria-label="Filter by your marks">
      <ul className="flex flex-wrap gap-2">
        {MARK_FILTERS.map(({ kind, label, icon }) => {
          const on = kind === active;
          return (
            <li key={kind}>
              <Link
                href={href(on ? null : kind)}
                aria-current={on ? 'true' : undefined}
                className={cn(
                  'inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-sm font-medium transition-colors',
                  on
                    ? 'border-accent bg-accent text-accent-ink'
                    : 'border-line-strong bg-surface text-ink hover:bg-surface-2'
                )}
              >
                <Icon icon={icon} size="sm" />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
