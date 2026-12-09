import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { requestOrigin } from '@/lib/requestOrigin';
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
  const next = safeNextPath(params.next ?? params.callbackUrl, '/', await requestOrigin());
  const user = await getCurrentUser();
  if (!user) redirect(`/sign-in?next=${encodeURIComponent('/welcome')}`);

  return (
    <>
      <h1 className="text-2xl">Welcome to Cook</h1>
      <p className="mt-1.5 mb-6 text-muted">One thing before you start.</p>
      <WelcomeForm next={next} defaultName={user.name ?? ''} />
    </>
  );
}
