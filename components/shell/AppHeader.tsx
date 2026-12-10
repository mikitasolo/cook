import Link from 'next/link';
import { Logo } from '@/components/Logo';
import { Search, ShoppingBasket } from 'lucide-react';
import { Icon } from '@/components/ui/Icon';
import { AccountMenu } from './AccountMenu';

export function AppHeader({ name }: { name: string }) {
  return (
    <header className="sticky top-0 z-20 border-b border-line/70 bg-paper/85 backdrop-blur-md print:hidden">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link href="/" className="-mx-1 rounded-md px-1" aria-label="Cook, home">
          <Logo />
        </Link>
        <div className="flex items-center gap-2">
          <Link
            href="/search"
            aria-label="Search recipes"
            title="Search recipes"
            className="inline-flex size-10 items-center justify-center rounded-full text-ink hover:bg-surface-2"
          >
            <Icon icon={Search} size="md" />
          </Link>
          <Link
            href="/shopping-list"
            aria-label="Shopping list"
            title="Shopping list"
            className="inline-flex size-10 items-center justify-center rounded-full text-ink hover:bg-surface-2"
          >
            <Icon icon={ShoppingBasket} size="md" />
          </Link>
          <AccountMenu name={name} />
        </div>
      </div>
    </header>
  );
}
