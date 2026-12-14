import { BookOpen } from 'lucide-react';
import type { Route } from 'next';
import Link from 'next/link';
import { CookbookCard } from '@/components/cookbooks/CookbookCard';
import { NewCookbookButton } from '@/components/cookbooks/NewCookbookButton';
import { RefreshWhenRestored } from '@/components/shell/RefreshWhenRestored';
import { EmptyState } from '@/components/ui/EmptyState';
import { getDb } from '@/db/client';
import { unreadCookbookIds } from '@/lib/activity/unread';
import { listCookbooks, type CookbookSummary } from '@/lib/cookbooks';
import { getT } from '@/lib/i18n/server';
import type { SearchHit } from '@/lib/recipes/data';
import { markedRecipes } from '@/lib/recipes/marks';
import { requireUser } from '@/lib/session';

function Shelf({
  id,
  title,
  cookbooks,
  unread,
  action,
}: {
  id: string;
  title: string;
  cookbooks: CookbookSummary[];
  unread: Set<string>;
  action?: React.ReactNode;
}) {
  return (
    <section aria-labelledby={id}>
      <div className="mb-4 flex items-center justify-between gap-4">
        <h2 id={id} className="text-xl">
          {title}
        </h2>
        {action}
      </div>
      <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 sm:gap-5 lg:grid-cols-4 xl:grid-cols-5">
        {cookbooks.map((cookbook) => (
          <li key={cookbook.id}>
            <CookbookCard cookbook={cookbook} unread={unread.has(cookbook.id)} />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** How many "want to cook" recipes the home page shows before "See all". */
const WANT_SHELF_CAP = 6;

/** The viewer's own "want to cook" recipes, newest mark first, capped. */
function WantShelf({
  recipes,
  title,
  seeAll,
}: {
  recipes: SearchHit[];
  title: string;
  seeAll: string;
}) {
  const more = recipes.length > WANT_SHELF_CAP;
  return (
    <section aria-labelledby="shelf-want">
      <div className="mb-4 flex items-center justify-between gap-4">
        <h2 id="shelf-want" className="text-xl">
          {title}
        </h2>
        {more && (
          <Link
            href={'/search?mark=want' as Route}
            className="text-sm font-medium text-accent underline-offset-4 hover:underline"
          >
            {seeAll}
          </Link>
        )}
      </div>
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {recipes.slice(0, WANT_SHELF_CAP).map((recipe) => (
          <li
            key={recipe.id}
            className="relative rounded-xl border border-line bg-surface px-4 py-3.5 hover:bg-surface-2"
          >
            <Link
              href={`/recipes/${recipe.id}` as Route}
              className="font-serif text-lg font-semibold outline-hidden after:absolute after:inset-0 after:rounded-xl focus-visible:after:outline-2 focus-visible:after:outline-ring"
            >
              {recipe.title}
            </Link>
            <p className="mt-0.5 text-sm text-muted">{recipe.cookbookName}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default async function HomePage() {
  const user = await requireUser('/');
  const t = await getT();
  const db = await getDb();
  const [{ owned, shared, unread }, want] = await Promise.all([
    listCookbooks(db, user.id).then(async (lists) => ({
      ...lists,
      unread: await unreadCookbookIds(
        db,
        user.id,
        [...lists.owned, ...lists.shared].map((cookbook) => cookbook.id)
      ),
    })),
    markedRecipes(db, user.id, 'want', WANT_SHELF_CAP + 1),
  ]);
  const firstName = user.name.split(' ')[0];

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-12">
      {/* Back to this page shows the router's kept copy: re-ask for the unread dots. */}
      <RefreshWhenRestored renderId={crypto.randomUUID()} />
      <h1 className="text-3xl sm:text-4xl">{t('home.greeting', { name: firstName })}</h1>
      <p className="mt-2 text-lg text-muted">{t('home.prompt')}</p>

      <div className="mt-10 space-y-12">
        {want.length > 0 && (
          <WantShelf recipes={want} title={t('home.wantToCook')} seeAll={t('home.seeAll')} />
        )}
        {owned.length > 0 ? (
          <Shelf
            id="shelf-own"
            title={t('home.yourCookbooks')}
            cookbooks={owned}
            unread={unread}
            action={<NewCookbookButton />}
          />
        ) : (
          <EmptyState
            icon={BookOpen}
            title={t('home.empty.title')}
            actions={<NewCookbookButton variant="primary" />}
          >
            {t('home.empty.body')}
          </EmptyState>
        )}
        {shared.length > 0 && (
          <Shelf
            id="shelf-shared"
            title={t('home.sharedWithYou')}
            cookbooks={shared}
            unread={unread}
          />
        )}
      </div>
    </main>
  );
}
