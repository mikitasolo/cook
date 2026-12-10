'use client';

import { RotateCw } from 'lucide-react';
import { useSyncExternalStore } from 'react';
import { buttonClassName } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { useT } from '@/lib/i18n/client';
import { safeNextPath } from '@/lib/safeRedirect';

const noop = () => () => {};

/**
 * "Try again": back to the page the service worker couldn't load, from
 * `?from=` (read in the browser: this page is served from the worker's cache,
 * rendered without it). Only a path on this site; home otherwise.
 */
export function RetryLink() {
  const t = useT();
  const href = useSyncExternalStore(
    noop,
    () => safeNextPath(new URLSearchParams(window.location.search).get('from'), '/'),
    () => '/'
  );
  return (
    <a href={href} className={buttonClassName({ variant: 'secondary', size: 'md' })}>
      <Icon icon={RotateCw} size="sm" />
      {t('offline.retry')}
    </a>
  );
}
