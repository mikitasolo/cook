import type { Metadata } from 'next';
import { ShoppingList } from '@/components/shopping/ShoppingList';
import { requireUser } from '@/lib/session';

export const metadata: Metadata = { title: 'Shopping list' };

/** The list lives in this browser (localStorage), so the page only shows the shell. */
export default async function ShoppingListPage() {
  const user = await requireUser('/shopping-list');
  return (
    <main className="mx-auto max-w-2xl px-4 py-8 sm:px-6 sm:py-12">
      <h1 className="text-3xl sm:text-4xl">Shopping list</h1>
      <p className="mt-2 text-lg text-muted">
        Kept in this browser, so it won&apos;t follow you to another phone or computer.
      </p>
      <ShoppingList userId={user.id} />
    </main>
  );
}
