import type { Metadata } from 'next';
import { RetryLink } from '@/components/offline/RetryLink';
import { SavedRecipes } from '@/components/offline/SavedRecipes';
import { getT } from '@/lib/i18n/server';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())('offline.title') };
}

/**
 * What the service worker shows offline for a page it hasn't kept (COOK-23):
 * kept once per app start, so it holds no one's data; the saved recipes are
 * listed in the browser from the cache.
 */
export default async function OfflinePage() {
  const t = await getT();
  return (
    <>
      <h1 className="text-2xl">{t('offline.title')}</h1>
      <p className="mt-2 text-sm text-muted">{t('offline.lead')}</p>
      <SavedRecipes />
      <div className="mt-6">
        <RetryLink />
      </div>
    </>
  );
}
