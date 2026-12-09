import { Logo } from '@/components/Logo';

/** Sign-in and welcome: the mark, one card, nothing else to look at. */
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col items-center px-4 pt-[12vh] pb-12">
      <Logo className="mb-8" />
      <div className="border-line bg-surface shadow-card w-full max-w-sm rounded-xl border p-6 sm:p-8">
        {children}
      </div>
    </div>
  );
}
