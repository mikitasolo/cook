import Link from 'next/link';
import type { Route } from 'next';
import { cn } from '@/lib/cn';

/**
 * Tags as links that filter their cookbook. With `active`, the chip for the
 * current filter is marked and links back to all recipes (keeping the sort
 * and the mark filter).
 */
export function TagChips({
  cookbookId,
  tags,
  active,
  sort,
  mark,
  label,
}: {
  cookbookId: string;
  tags: string[];
  active?: string | null;
  sort?: string;
  /** The viewer's mark filter, kept when picking a tag. */
  mark?: string | null;
  label: string;
}) {
  if (tags.length === 0) return null;
  const href = (tag: string | null) => {
    const params = new URLSearchParams();
    if (tag) params.set('tag', tag);
    if (mark) params.set('mark', mark);
    if (sort && sort !== 'recent') params.set('sort', sort);
    const query = params.toString();
    return `/cookbooks/${cookbookId}${query ? `?${query}` : ''}` as Route;
  };
  return (
    <nav aria-label={label}>
      <ul className="flex flex-wrap gap-2">
        {tags.map((tag) => {
          const on = tag === active;
          return (
            <li key={tag}>
              <Link
                href={href(on ? null : tag)}
                aria-current={on ? 'true' : undefined}
                className={cn(
                  'inline-flex h-8 items-center rounded-full border px-3 text-sm font-medium transition-colors',
                  on
                    ? 'border-accent bg-accent text-accent-ink'
                    : 'border-line-strong bg-surface text-ink hover:bg-surface-2'
                )}
              >
                {tag}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
