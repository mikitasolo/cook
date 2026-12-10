'use client';

import { MailX } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState, useTransition } from 'react';
import { Button, buttonClassName } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { UNSUBSCRIBE_TOKEN_FORMAT } from '@/lib/digest/tokenFormat';
import { useT } from '@/lib/i18n/client';
import { unsubscribeAction } from './actions';

function readToken(): string | null {
  const found = window.location.hash.slice(1);
  return UNSUBSCRIBE_TOKEN_FORMAT.test(found) ? found : null;
}

/**
 * The weekly email's unsubscribe link (/unsubscribe#token), no sign-in needed.
 * The token is read from the fragment and removed from the address bar at
 * once. Turning off takes a click, so a mail scanner opening the link changes
 * nothing.
 */
export default function Unsubscribe() {
  const t = useT();
  const [token] = useState(readToken);
  const [status, setStatus] = useState<'ready' | 'done' | 'invalid'>(token ? 'ready' : 'invalid');
  const [error, setError] = useState(false);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (window.location.hash) window.history.replaceState(null, '', '/unsubscribe');
  }, []);

  if (status !== 'ready') {
    const done = status === 'done';
    return (
      <div>
        <span className="mb-4 inline-flex size-12 items-center justify-center rounded-full bg-accent-soft text-accent">
          <Icon icon={MailX} size="lg" />
        </span>
        <h1 className="text-2xl">
          {done ? t('unsubscribe.doneTitle') : t('unsubscribe.invalidTitle')}
        </h1>
        <p className="mt-2 text-muted">
          {done ? t('unsubscribe.doneBody') : t('unsubscribe.invalidBody')}
        </p>
        <Link
          href="/account"
          className={buttonClassName({ variant: 'secondary', className: 'mt-6 w-full' })}
        >
          {t('unsubscribe.openCook')}
        </Link>
      </div>
    );
  }

  return (
    <div>
      <span className="mb-4 inline-flex size-12 items-center justify-center rounded-full bg-accent-soft text-accent">
        <Icon icon={MailX} size="lg" />
      </span>
      <h1 className="text-2xl">{t('unsubscribe.title')}</h1>
      <p className="mt-2 text-muted">{t('unsubscribe.body')}</p>
      {error && (
        <p
          role="alert"
          className="mt-4 rounded-md bg-danger-soft px-3 py-2 text-sm font-medium text-danger"
        >
          {t('unsubscribe.error')}
        </p>
      )}
      <Button
        className="mt-6 w-full"
        pending={pending}
        onClick={() =>
          startTransition(async () => {
            if (!token) return;
            setError(false);
            try {
              setStatus((await unsubscribeAction(token)).status);
            } catch {
              setError(true);
            }
          })
        }
      >
        {pending ? t('unsubscribe.pending') : t('unsubscribe.confirm')}
      </Button>
    </div>
  );
}
