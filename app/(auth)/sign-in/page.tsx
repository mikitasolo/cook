import type { Metadata, Route } from 'next';
import { redirect } from 'next/navigation';
import { ClearOfflineData } from '@/components/offline/ClearOfflineData';
import { turnstileKeys } from '@/lib/env';
import { requestOrigin } from '@/lib/requestOrigin';
import { safeNextPath } from '@/lib/safeRedirect';
import { getT } from '@/lib/i18n/server';
import { getCurrentUser } from '@/lib/session';
import { SignInForm } from './SignInForm';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())('signIn.title') };
}

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; callbackUrl?: string; error?: string; deleted?: string }>;
}) {
  const params = await searchParams;
  // Auth.js passes `callbackUrl`; our own redirects pass `next`.
  const next = safeNextPath(params.next ?? params.callbackUrl, '/', await requestOrigin());
  if (await getCurrentUser()) redirect(next as Route);

  return (
    <>
      {/* Signed out, however it happened: no recipe stays kept for offline (COOK-23). */}
      <ClearOfflineData />
      <SignInForm
        next={next}
        linkExpired={params.error === 'Verification'}
        accountDeleted={params.deleted === '1'}
        turnstileSiteKey={turnstileKeys()?.siteKey ?? null}
      />
    </>
  );
}
