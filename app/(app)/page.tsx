import { BookOpen } from 'lucide-react';
import { CookbookCard } from '@/components/cookbooks/CookbookCard';
import { NewCookbookButton } from '@/components/cookbooks/NewCookbookButton';
import { EmptyState } from '@/components/ui/EmptyState';
import { getDb } from '@/db/client';
import { listCookbooks, type CookbookSummary } from '@/lib/cookbooks';
import { requireUser } from '@/lib/session';

function Shelf({
  id,
  title,
  cookbooks,
  action,
}: {
  id: string;
  title: string;
  cookbooks: CookbookSummary[];
  action?: React.ReactNode;
}) {
  return (
    <section aria-labelledby={id}>
      <div className="mb-4 flex items-center justify-between gap-4">
        <h2 id={id} className="text-xl">
          {title}
        </h2>
        {action}
      </div>
      <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 sm:gap-5 lg:grid-cols-4 xl:grid-cols-5">
        {cookbooks.map((cookbook) => (
          <li key={cookbook.id}>
            <CookbookCard cookbook={cookbook} />
          </li>
        ))}
      </ul>
    </section>
  );
}

export default async function HomePage() {
  const user = await requireUser('/');
  const { owned, shared } = await listCookbooks(await getDb(), user.id);
  const firstName = user.name.split(' ')[0];

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-12">
      <h1 className="text-3xl sm:text-4xl">Hi, {firstName}</h1>
      <p className="mt-2 text-lg text-muted">What are we cooking?</p>

      <div className="mt-10 space-y-12">
        {owned.length > 0 ? (
          <Shelf
            id="shelf-own"
            title="Your cookbooks"
            cookbooks={owned}
            action={<NewCookbookButton />}
          />
        ) : (
          <EmptyState
            icon={BookOpen}
            title="Start a cookbook"
            actions={<NewCookbookButton variant="primary" />}
          >
            A cookbook holds your recipes. Make one for the family, one for baking, one for
            experiments.
          </EmptyState>
        )}
        {shared.length > 0 && (
          <Shelf id="shelf-shared" title="Shared with you" cookbooks={shared} />
        )}
      </div>
    </main>
  );
}
