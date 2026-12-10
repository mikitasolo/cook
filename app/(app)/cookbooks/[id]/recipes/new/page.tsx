import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { createRecipeAction } from '@/app/(app)/recipes/actions';
import { importRecipeAction } from '@/app/(app)/recipes/importActions';
import { NewRecipe } from '@/components/recipes/NewRecipe';
import { getDb } from '@/db/client';
import { can, getCookbookAccess } from '@/lib/access';
import { cookbookTags } from '@/lib/recipes/data';
import { getT } from '@/lib/i18n/server';
import { requireUser } from '@/lib/session';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())('form.newTitle') };
}
// The import action runs here: a page fetch and a photo fetch (10 s deadline
// each) and a sharp re-encode, so it gets the upload route's time.
export const maxDuration = 30;

export default async function NewRecipePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const t = await getT();
  const user = await requireUser(`/cookbooks/${id}/recipes/new`);
  const access = await getCookbookAccess(await getDb(), user.id, id);
  // A viewer gets the same not-found as a stranger: there's nothing for them here.
  if (!access || !can(access.role, 'editRecipes')) notFound();

  return (
    <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6 sm:py-12">
      <p className="text-sm text-muted">{access.cookbook.name}</p>
      <h1 className="mt-1 mb-8 text-3xl sm:text-4xl">{t('form.newTitle')}</h1>
      <NewRecipe
        importRecipe={importRecipeAction.bind(null, id)}
        onSave={createRecipeAction.bind(null, id)}
        cancelHref={`/cookbooks/${id}`}
        tagSuggestions={await cookbookTags(await getDb(), id)}
      />
    </main>
  );
}
