import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { requestOrigin } from '@/lib/requestOrigin';
import { safeNextPath } from '@/lib/safeRedirect';
import { getT } from '@/lib/i18n/server';
import { getCurrentUser } from '@/lib/session';
import { WelcomeForm } from './WelcomeForm';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())('welcome.title') };
}

export default async function WelcomePage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; callbackUrl?: string }>;
}) {
  const t = await getT();
  const params = await searchParams;
  const next = safeNextPath(params.next ?? params.callbackUrl, '/', await requestOrigin());
  const user = await getCurrentUser();
  if (!user) redirect(`/sign-in?next=${encodeURIComponent('/welcome')}`);

  return (
    <>
      <h1 className="text-2xl">{t('welcome.title')}</h1>
      <p className="mt-1.5 mb-6 text-muted">{t('welcome.lead')}</p>
      <WelcomeForm next={next} defaultName={user.name ?? ''} />
    </>
  );
}
