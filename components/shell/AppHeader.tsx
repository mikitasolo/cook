import Link from 'next/link';
import { Logo } from '@/components/Logo';
import { AccountMenu } from './AccountMenu';

export function AppHeader({ name }: { name: string }) {
  return (
    <header className="sticky top-0 z-20 border-b border-line/70 bg-paper/85 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link href="/" className="-mx-1 rounded-md px-1" aria-label="Cook, home">
          <Logo />
        </Link>
        <AccountMenu name={name} />
      </div>
    </header>
  );
}
