import { Logo } from '@/components/Logo';

/** Sign-in and welcome: the mark, one card, nothing else to look at. */
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col items-center px-4 pt-[12vh] pb-12">
      <Logo className="mb-8" />
      <div className="w-full max-w-sm rounded-xl border border-line bg-surface p-6 shadow-card sm:p-8">
        {children}
      </div>
    </div>
  );
}
