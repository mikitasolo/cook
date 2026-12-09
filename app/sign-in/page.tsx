import type { Metadata, Route } from 'next';
import { redirect } from 'next/navigation';
import { safeNextPath } from '@/lib/safeRedirect';
import { getCurrentUser } from '@/lib/session';
import { SignInForm } from './SignInForm';

export const metadata: Metadata = { title: 'Sign in' };

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; callbackUrl?: string; error?: string }>;
}) {
  const params = await searchParams;
  // Auth.js passes `callbackUrl`; our own redirects pass `next`.
  const next = safeNextPath(params.next ?? params.callbackUrl);
  if (await getCurrentUser()) redirect(next as Route);

  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-6 py-16">
      <h1 className="text-3xl font-semibold tracking-tight">Sign in to Cook</h1>
      <p className="mt-2 mb-8">No password: we email you a link.</p>
      <SignInForm next={next} linkExpired={params.error === 'Verification'} />
    </main>
  );
}
