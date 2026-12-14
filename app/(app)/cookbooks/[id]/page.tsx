import { CookingPot, Plus, Users } from 'lucide-react';
import type { Metadata, Route } from 'next';
import Link from 'next/link';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { ActivityFeed } from '@/components/cookbooks/ActivityFeed';
import { CookbookActions } from '@/components/cookbooks/CookbookActions';
import { MarkChips } from '@/components/recipes/MarkChips';
import { RecipeCard } from '@/components/recipes/RecipeCard';
import { SortSelect } from '@/components/recipes/SortSelect';
import { TagChips } from '@/components/recipes/TagChips';
import { buttonClassName } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { EmptyState } from '@/components/ui/EmptyState';
import { getDb } from '@/db/client';
import { can, getCookbookAccess } from '@/lib/access';
import { getCookbookActivity } from '@/lib/activity/data';
import { markCookbookSeenOnRead } from '@/lib/activity/unread';
import { todayIn } from '@/lib/calendarDate';
import { cookbookTags, listRecipes, parseSort } from '@/lib/recipes/data';
import { parseMarkKind } from '@/lib/recipes/marks';
import { normalizeTag } from '@/lib/recipes/search';
import { getT } from '@/lib/i18n/server';
import { roleLabel } from '@/lib/roleLabel';
import { getCurrentUser, requireUser } from '@/lib/session';

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tag?: string; sort?: string; mark?: string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const user = await getCurrentUser();
  const access = user && (await getCookbookAccess(await getDb(), user.id, id));
  return { title: access ? access.cookbook.name : (await getT())('common.notFound') };
}

export default async function CookbookPage({ params, searchParams }: Props) {
  const { id } = await params;
  const query = await searchParams;
  const t = await getT();
  const user = await requireUser(`/cookbooks/${id}`);
  const db = await getDb();
  const access = await getCookbookAccess(db, user.id, id);
  if (!access) notFound();
  const { cookbook, role } = access;
  const sort = parseSort(query.sort);
  const tag = query.tag ? normalizeTag(query.tag) : null;
  const mark = parseMarkKind(query.mark);
  // Before the reads below, so anything written while they run still counts
  // as new next time (the home shelf's unread dot).
  await markCookbookSeenOnRead(db, user.id, cookbook.id, await headers());
  const [recipes, tags, activity] = await Promise.all([
    listRecipes(db, cookbook.id, { tag, sort, mark: mark && { userId: user.id, kind: mark } }),
    cookbookTags(db, cookbook.id),
    getCookbookActivity(db, user.id, cookbook.id),
  ]);
  const filtered = Boolean(tag || mark);
  const currentYear = Number(todayIn('UTC').slice(0, 4));
  const canAdd = can(role, 'editRecipes');
  const addLink = (
    <Link
      href={`/cookbooks/${cookbook.id}/recipes/new` as Route}
      className={buttonClassName({ size: recipes.length || filtered ? 'md' : 'lg' })}
    >
      <Icon icon={Plus} size={recipes.length || filtered ? 'sm' : 'md'} />
      {t('cookbook.addRecipe')}
    </Link>
  );

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-12">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-3xl [overflow-wrap:break-word] sm:text-4xl">{cookbook.name}</h1>
          {role !== 'owner' && <p className="mt-2 text-muted">{roleLabel(role, t)}</p>}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {canAdd && (recipes.length > 0 || filtered) && addLink}
          <Link
            href={`/cookbooks/${cookbook.id}/people` as Route}
            className={buttonClassName({ variant: 'secondary', size: 'md' })}
          >
            <Icon icon={Users} size="sm" />
            {can(role, 'manage') ? t('cookbook.share') : t('cookbook.people')}
          </Link>
          {can(role, 'manage') && <CookbookActions cookbookId={cookbook.id} name={cookbook.name} />}
        </div>
      </div>

      {(recipes.length > 0 || filtered) && (
        <div className="mt-8 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex flex-col gap-3">
            <MarkChips
              path={`/cookbooks/${cookbook.id}`}
              keep={{ tag, sort: sort === 'recent' ? null : sort }}
              active={mark}
              t={t}
            />
            <TagChips
              cookbookId={cookbook.id}
              tags={tags}
              active={tag}
              sort={sort}
              mark={mark}
              label={t('cookbook.filterByTag')}
            />
          </div>
          {recipes.length > 1 && <SortSelect value={sort} />}
        </div>
      )}

      {recipes.length > 0 ? (
        <ul className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {recipes.map((recipe) => (
            <li key={recipe.id}>
              <RecipeCard recipe={recipe} currentYear={currentYear} t={t} />
            </li>
          ))}
        </ul>
      ) : filtered ? (
        <EmptyState
          icon={CookingPot}
          title={
            tag
              ? mark
                ? t(`cookbook.empty.tag.${mark}`, { tag })
                : t('cookbook.empty.tag', { tag })
              : mark
                ? t(`cookbook.empty.mark.${mark}`)
                : t('cookbook.empty.none')
          }
          className="mt-10"
        >
          {mark && !tag ? t('cookbook.empty.markHint') : t('cookbook.empty.filterHint')}
        </EmptyState>
      ) : (
        <EmptyState
          icon={CookingPot}
          title={t('cookbook.empty.none')}
          className="mt-10"
          actions={canAdd ? addLink : undefined}
        >
          {canAdd ? t('cookbook.empty.editor') : t('cookbook.empty.viewer')}
        </EmptyState>
      )}

      {activity?.shared && <ActivityFeed items={activity.items} currentYear={currentYear} t={t} />}
    </main>
  );
}
