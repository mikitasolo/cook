import type { Metadata } from 'next';
import { ShoppingList } from '@/components/shopping/ShoppingList';
import { getT } from '@/lib/i18n/server';
import { requireUser } from '@/lib/session';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())('shopping.title') };
}

/**
 * The page is only the shell: the list is loaded and saved by the browser
 * (`useShoppingList`), which also brings in a list this browser kept before
 * the list was synced.
 */
export default async function ShoppingListPage() {
  const user = await requireUser('/shopping-list');
  const t = await getT();
  return (
    <main className="mx-auto max-w-2xl px-4 py-8 sm:px-6 sm:py-12">
      <h1 className="text-3xl sm:text-4xl">{t('shopping.title')}</h1>
      <p className="mt-2 text-lg text-muted">{t('shopping.lead')}</p>
      <ShoppingList userId={user.id} />
    </main>
  );
}
