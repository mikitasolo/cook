import { Search } from 'lucide-react';
import type { Metadata, Route } from 'next';
import Link from 'next/link';
import { MARK_FILTERS, MarkChips } from '@/components/recipes/MarkChips';
import { EmptyState } from '@/components/ui/EmptyState';
import { Icon } from '@/components/ui/Icon';
import { getDb } from '@/db/client';
import { plural } from '@/lib/plural';
import { searchRecipes } from '@/lib/recipes/data';
import { markedRecipes, parseMarkKind } from '@/lib/recipes/marks';
import { requireUser } from '@/lib/session';

export const metadata: Metadata = { title: 'Search' };

/** Every marked recipe, when no words are typed: family-sized, so one generous page. */
const MARKED_LIST_MAX = 500;

/**
 * Search every cookbook you can open by name, ingredient or tag, optionally
 * only your favourites or "want to cook" (`?mark=`; with no words, all of
 * them). A plain GET form: works before JavaScript loads, and the query is a
 * shareable URL (marks are the viewer's own, so it shows each person theirs).
 */
export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; mark?: string }>;
}) {
  const params = await searchParams;
  const q = typeof params.q === 'string' ? params.q : '';
  const mark = parseMarkKind(params.mark);
  const back = new URLSearchParams();
  if (q) back.set('q', q);
  if (mark) back.set('mark', mark);
  const user = await requireUser(`/search${back.size ? `?${back}` : ''}`);
  const query = q.trim().slice(0, 100);
  const db = await getDb();
  const hits = query
    ? await searchRecipes(db, user.id, query, { mark })
    : mark
      ? await markedRecipes(db, user.id, mark, MARKED_LIST_MAX)
      : [];
  const markLabel = MARK_FILTERS.find((filter) => filter.kind === mark)?.label;

  return (
    <main className="mx-auto max-w-2xl px-4 py-8 sm:px-6 sm:py-12">
      <h1 className="text-3xl sm:text-4xl">Search</h1>
      <form role="search" action="/search" className="relative mt-6">
        <label htmlFor="q" className="sr-only">
          Search recipes
        </label>
        <Icon
          icon={Search}
          size="md"
          className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-muted"
        />
        <input
          id="q"
          name="q"
          type="search"
          defaultValue={query}
          autoFocus={!query && !mark}
          enterKeyHint="search"
          placeholder="Borscht, beets, “quick”…"
          className="block h-12 w-full rounded-full border border-line-strong bg-surface pr-4 pl-11 text-base text-ink placeholder:text-muted/70 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/20 focus-visible:outline-hidden"
        />
        {mark && <input type="hidden" name="mark" value={mark} />}
      </form>
      <div className="mt-4">
        <MarkChips path="/search" keep={{ q: query }} active={mark} />
      </div>

      {(query || mark) && (
        <section aria-live="polite" className="mt-8">
          {hits.length === 0 ? (
            query ? (
              <EmptyState
                icon={Search}
                title={`Nothing for “${query}”${markLabel ? ` in ${markLabel.toLowerCase()}` : ''}`}
              >
                Try one word, or an ingredient. Search looks at recipe names, ingredients and tags
                in every cookbook you can open.
              </EmptyState>
            ) : (
              <EmptyState icon={Search} title={`Nothing in ${markLabel?.toLowerCase()} yet`}>
                Open a recipe and tap the heart or the bookmark to keep it here. Only you see your
                marks.
              </EmptyState>
            )
          ) : (
            <>
              <p className="mb-3 text-sm text-muted">{plural(hits.length, 'recipe')}</p>
              <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
                {hits.map((hit) => (
                  <li key={hit.id} className="relative px-4 py-3.5 hover:bg-surface-2">
                    <Link
                      href={`/recipes/${hit.id}` as Route}
                      className="font-serif text-lg font-semibold outline-hidden after:absolute after:inset-0 focus-visible:after:outline-2 focus-visible:after:outline-ring"
                    >
                      {hit.title}
                    </Link>
                    <p className="mt-0.5 text-sm text-muted">
                      {hit.cookbookName}
                      {hit.tags.length > 0 && ` · ${hit.tags.join(', ')}`}
                    </p>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}
    </main>
  );
}
