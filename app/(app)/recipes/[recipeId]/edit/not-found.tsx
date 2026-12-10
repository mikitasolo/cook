import { CookingPot } from 'lucide-react';
import Link from 'next/link';
import { buttonClassName } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { getT } from '@/lib/i18n/server';

/** The same answer whether the recipe never existed, was deleted, or isn't shared with you. */
export default async function RecipeNotFound() {
  const t = await getT();
  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-12">
      <EmptyState
        icon={CookingPot}
        title={t('notFound.recipe.title')}
        actions={
          <Link href="/" className={buttonClassName({ variant: 'secondary', size: 'md' })}>
            {t('common.backToCookbooks')}
          </Link>
        }
      >
        {t('notFound.recipe.body')}
      </EmptyState>
    </main>
  );
}
