import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { safeNextPath } from '@/lib/safeRedirect';
import { getCurrentUser } from '@/lib/session';
import { WelcomeForm } from './WelcomeForm';

export const metadata: Metadata = { title: 'Welcome' };

export default async function WelcomePage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; callbackUrl?: string }>;
}) {
  const params = await searchParams;
  const next = safeNextPath(params.next ?? params.callbackUrl);
  const user = await getCurrentUser();
  if (!user) redirect(`/sign-in?next=${encodeURIComponent('/welcome')}`);

  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-6 py-16">
      <h1 className="text-3xl font-semibold tracking-tight">Welcome to Cook</h1>
      <p className="mt-2 mb-8">One thing before you start.</p>
      <WelcomeForm next={next} defaultName={user.name ?? ''} />
    </main>
  );
}
