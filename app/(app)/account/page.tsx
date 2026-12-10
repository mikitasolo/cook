import { Download } from 'lucide-react';
import type { Metadata } from 'next';
import { DeleteAccount } from '@/components/account/DeleteAccount';
import { DigestSetting } from '@/components/account/DigestSetting';
import { buttonClassName } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { getDb } from '@/db/client';
import { listOwnedCookbooks } from '@/lib/account';
import { isDigestOn } from '@/lib/digest/data';
import { getT } from '@/lib/i18n/server';
import { requireUser } from '@/lib/session';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())('shell.yourAccount') };
}

export default async function AccountPage() {
  const user = await requireUser('/account');
  const db = await getDb();
  const [owned, digestOn, t] = await Promise.all([
    listOwnedCookbooks(db, user.id),
    isDigestOn(db, user.id),
    getT(),
  ]);

  return (
    <main className="mx-auto max-w-2xl px-4 py-8 sm:px-6 sm:py-12">
      <h1 className="text-3xl sm:text-4xl">{t('shell.yourAccount')}</h1>
      <p className="mt-2 text-muted">{t('account.signedInAs', { name: user.name ?? '' })}</p>

      <section aria-labelledby="export-heading" className="mt-10">
        <h2 id="export-heading" className="text-xl">
          {t('account.data')}
        </h2>
        <p className="mt-2 text-muted">
          {t('account.dataBody')}
        </p>
        {/* A plain link: the route answers a file download. */}
        <a
          href="/account/export"
          className={buttonClassName({ variant: 'secondary', size: 'md', className: 'mt-4' })}
        >
          <Icon icon={Download} size="sm" />
          {t('account.download')}
        </a>
      </section>

      <section aria-labelledby="digest-heading" className="mt-10 border-t border-line pt-10">
        <h2 id="digest-heading" className="text-xl">
          {t('digest.heading')}
        </h2>
        <p className="mt-2 text-muted">{t('digest.description')}</p>
        <DigestSetting on={digestOn} />
      </section>

      <section aria-labelledby="delete-heading" className="mt-10 border-t border-line pt-10">
        <h2 id="delete-heading" className="text-xl">
          {t('account.delete')}
        </h2>
        <p className="mt-2 mb-4 text-muted">
          {t('account.deleteLead')}
        </p>
        <DeleteAccount ownedCookbooks={owned} />
      </section>
    </main>
  );
}
