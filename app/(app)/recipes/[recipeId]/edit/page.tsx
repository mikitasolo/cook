import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { updateRecipeAction } from '@/app/(app)/recipes/actions';
import { RecipeForm, type RecipeDraft } from '@/components/recipes/RecipeForm';
import { getDb } from '@/db/client';
import { can } from '@/lib/access';
import { recipePhotos } from '@/lib/photos/data';
import { cookbookTags, getRecipeForUser } from '@/lib/recipes/data';
import { getT } from '@/lib/i18n/server';
import { requireUser } from '@/lib/session';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())('form.editTitle') };
}

export default async function EditRecipePage({
  params,
}: {
  params: Promise<{ recipeId: string }>;
}) {
  const { recipeId } = await params;
  const t = await getT();
  const user = await requireUser(`/recipes/${recipeId}/edit`);
  const found = await getRecipeForUser(await getDb(), user.id, recipeId);
  if (!found || !can(found.access.role, 'editRecipes')) notFound();
  const { recipe } = found;

  const draft: RecipeDraft = {
    title: recipe.title,
    description: recipe.description ?? '',
    servings: recipe.servings?.toString() ?? '',
    prepMinutes: recipe.prepMinutes?.toString() ?? '',
    cookMinutes: recipe.cookMinutes?.toString() ?? '',
    ingredients: recipe.ingredients,
    steps: recipe.steps,
    notes: recipe.notes ?? '',
    sourceUrl: recipe.sourceUrl ?? '',
    tags: recipe.tags,
    photos: await recipePhotos(await getDb(), recipe.id),
  };

  return (
    <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6 sm:py-12">
      <p className="text-sm text-muted">{found.access.cookbook.name}</p>
      <h1 className="mt-1 mb-8 text-3xl sm:text-4xl">{t('form.editTitle')}</h1>
      <RecipeForm
        initial={draft}
        onSave={updateRecipeAction.bind(null, recipeId)}
        cancelHref={`/recipes/${recipeId}`}
        submitLabel={t('form.saveChanges')}
        tagSuggestions={await cookbookTags(await getDb(), recipe.cookbookId)}
      />
    </main>
  );
}
