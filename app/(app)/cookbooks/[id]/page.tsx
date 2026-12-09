import { CookingPot, Plus, Users } from 'lucide-react';
import type { Metadata, Route } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { CookbookActions } from '@/components/cookbooks/CookbookActions';
import { RecipeCard } from '@/components/recipes/RecipeCard';
import { buttonClassName } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { EmptyState } from '@/components/ui/EmptyState';
import { getDb } from '@/db/client';
import { can, getCookbookAccess } from '@/lib/access';
import { todayIn } from '@/lib/calendarDate';
import { listRecipes } from '@/lib/recipes/data';
import { roleLabel } from '@/lib/roleLabel';
import { getCurrentUser, requireUser } from '@/lib/session';

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const user = await getCurrentUser();
  const access = user && (await getCookbookAccess(await getDb(), user.id, id));
  return { title: access ? access.cookbook.name : 'Not found' };
}

export default async function CookbookPage({ params }: Props) {
  const { id } = await params;
  const user = await requireUser(`/cookbooks/${id}`);
  const db = await getDb();
  const access = await getCookbookAccess(db, user.id, id);
  if (!access) notFound();
  const { cookbook, role } = access;
  const recipes = await listRecipes(db, cookbook.id);
  const currentYear = Number(todayIn('UTC').slice(0, 4));
  const canAdd = can(role, 'editRecipes');
  const addLink = (
    <Link
      href={`/cookbooks/${cookbook.id}/recipes/new` as Route}
      className={buttonClassName({ size: recipes.length ? 'md' : 'lg' })}
    >
      <Icon icon={Plus} size={recipes.length ? 'sm' : 'md'} />
      Add recipe
    </Link>
  );

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-12">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-3xl [overflow-wrap:break-word] sm:text-4xl">{cookbook.name}</h1>
          {role !== 'owner' && <p className="mt-2 text-muted">{roleLabel(role)}</p>}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {canAdd && recipes.length > 0 && addLink}
          <Link
            href={`/cookbooks/${cookbook.id}/people` as Route}
            className={buttonClassName({ variant: 'secondary', size: 'md' })}
          >
            <Icon icon={Users} size="sm" />
            {can(role, 'manage') ? 'Share' : 'People'}
          </Link>
          {can(role, 'manage') && <CookbookActions cookbookId={cookbook.id} name={cookbook.name} />}
        </div>
      </div>

      {recipes.length > 0 ? (
        <ul className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {recipes.map((recipe) => (
            <li key={recipe.id}>
              <RecipeCard recipe={recipe} currentYear={currentYear} />
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState
          icon={CookingPot}
          title="No recipes yet"
          className="mt-10"
          actions={canAdd ? addLink : undefined}
        >
          {canAdd
            ? 'Start with the dish everyone asks you to make.'
            : 'Recipes added here will show up for you.'}
        </EmptyState>
      )}
    </main>
  );
}
