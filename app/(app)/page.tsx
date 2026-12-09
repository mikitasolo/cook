import { BookOpen } from 'lucide-react';
import { EmptyState } from '@/components/ui/EmptyState';
import { requireUser } from '@/lib/session';

export default async function HomePage() {
  const user = await requireUser('/');
  const firstName = user.name.split(' ')[0];

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-12">
      <h1 className="text-3xl sm:text-4xl">Hi, {firstName}</h1>
      <p className="text-muted mt-2 text-lg">What are we cooking?</p>
      <EmptyState icon={BookOpen} title="Your cookbooks will live here" className="mt-10">
        Soon you&apos;ll keep recipes here, share them with family, and remember every time a dish
        was made.
      </EmptyState>
    </main>
  );
}
