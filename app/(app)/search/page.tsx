import { Search } from 'lucide-react';
import type { Metadata, Route } from 'next';
import Link from 'next/link';
import { EmptyState } from '@/components/ui/EmptyState';
import { Icon } from '@/components/ui/Icon';
import { getDb } from '@/db/client';
import { plural } from '@/lib/plural';
import { searchRecipes } from '@/lib/recipes/data';
import { requireUser } from '@/lib/session';

export const metadata: Metadata = { title: 'Search' };

/**
 * Search every cookbook you can open by name, ingredient or tag. A plain GET
 * form: works before JavaScript loads, and the query is a shareable URL.
 */
export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const { q = '' } = await searchParams;
  const user = await requireUser(`/search${q ? `?q=${encodeURIComponent(q)}` : ''}`);
  const query = q.trim().slice(0, 100);
  const hits = query ? await searchRecipes(await getDb(), user.id, query) : [];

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
          autoFocus={!query}
          enterKeyHint="search"
          placeholder="Borscht, beets, “quick”…"
          className="block h-12 w-full rounded-full border border-line-strong bg-surface pr-4 pl-11 text-base text-ink placeholder:text-muted/70 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/20 focus-visible:outline-hidden"
        />
      </form>

      {query && (
        <section aria-live="polite" className="mt-8">
          {hits.length === 0 ? (
            <EmptyState icon={Search} title={`Nothing for “${query}”`}>
              Try one word, or an ingredient. Search looks at recipe names, ingredients and tags in
              every cookbook you can open.
            </EmptyState>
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
