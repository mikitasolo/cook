import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { CookMode } from '@/components/cookMode/CookMode';
import { getDb } from '@/db/client';
import { can } from '@/lib/access';
import { getRecipeForUser } from '@/lib/recipes/data';
import { buildCookSteps } from '@/lib/recipes/cookMode';
import { getT } from '@/lib/i18n/server';
import { getCurrentUser, requireUser } from '@/lib/session';

type Props = { params: Promise<{ recipeId: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { recipeId } = await params;
  const user = await getCurrentUser();
  const found = user && (await getRecipeForUser(await getDb(), user.id, recipeId));
  const t = await getT();
  return {
    title: found ? t('recipe.cookTitle', { title: found.recipe.title }) : t('common.notFound'),
  };
}

/** Anyone who can open the recipe can cook from it: no extra permission. */
export default async function CookModePage({ params }: Props) {
  const { recipeId } = await params;
  const user = await requireUser(`/recipes/${recipeId}/cook`);
  const found = await getRecipeForUser(await getDb(), user.id, recipeId);
  if (!found) notFound();
  const { recipe, access } = found;
  return (
    <CookMode
      recipeId={recipe.id}
      title={recipe.title}
      steps={buildCookSteps(recipe.steps)}
      ingredients={recipe.ingredients}
      servings={recipe.servings}
      canLog={can(access.role, 'log')}
      exitHref={`/recipes/${recipe.id}`}
    />
  );
}
