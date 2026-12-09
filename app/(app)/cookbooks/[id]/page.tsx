import { CookingPot } from 'lucide-react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { CookbookActions } from '@/components/cookbooks/CookbookActions';
import { EmptyState } from '@/components/ui/EmptyState';
import { getDb } from '@/db/client';
import { can, getCookbookAccess } from '@/lib/access';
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
  const access = await getCookbookAccess(await getDb(), user.id, id);
  if (!access) notFound();
  const { cookbook, role } = access;

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-12">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-3xl [overflow-wrap:anywhere] sm:text-4xl">{cookbook.name}</h1>
          {role !== 'owner' && <p className="mt-2 text-muted">{roleLabel(role)}</p>}
        </div>
        {can(role, 'manage') && <CookbookActions cookbookId={cookbook.id} name={cookbook.name} />}
      </div>

      <EmptyState icon={CookingPot} title="No recipes yet" className="mt-10">
        {can(role, 'editRecipes')
          ? 'Start with the dish everyone asks you to make.'
          : 'Recipes added here will show up for you.'}
      </EmptyState>
    </main>
  );
}
