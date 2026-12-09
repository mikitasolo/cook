import { CookingPot } from 'lucide-react';
import Link from 'next/link';
import { buttonClassName } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';

/** The same answer whether the recipe never existed, was deleted, or isn't shared with you. */
export default function RecipeNotFound() {
  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-12">
      <EmptyState
        icon={CookingPot}
        title="This recipe isn’t here"
        actions={
          <Link href="/" className={buttonClassName({ variant: 'secondary', size: 'md' })}>
            Back to your cookbooks
          </Link>
        }
      >
        It may have been deleted, or it isn’t shared with you.
      </EmptyState>
    </main>
  );
}
