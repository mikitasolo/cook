'use client';

import { CloudOff } from 'lucide-react';
import { usePathname } from 'next/navigation';
import { useEffect, useSyncExternalStore } from 'react';
import { Icon } from '@/components/ui/Icon';
import { useT } from '@/lib/i18n/client';
import { rememberForOffline, startOffline } from '@/lib/offline/client';

// Only a production build registers the worker: in dev its cache-first build
// files would serve stale code after every edit.
const ENABLED = process.env.NODE_ENV === 'production';
export const REMEMBER_AFTER_MS = 2000;

function subscribe(onChange: () => void) {
  window.addEventListener('online', onChange);
  window.addEventListener('offline', onChange);
  return () => {
    window.removeEventListener('online', onChange);
    window.removeEventListener('offline', onChange);
  };
}

/**
 * Offline recipes for the signed-in app (COOK-23): registers the service
 * worker for this person, asks it to keep each page they open (it keeps only
 * recipes and their cook mode), and says so when the device is offline.
 * Rendered only by the signed-in layout, so a signed-out visitor never gets a
 * worker or a cache.
 */
export function OfflineSync({ userId, enabled = ENABLED }: { userId: string; enabled?: boolean }) {
  const pathname = usePathname();
  const t = useT();
  const offline = useSyncExternalStore(
    subscribe,
    () => !navigator.onLine,
    () => false
  );

  useEffect(() => {
    if (enabled) void startOffline(userId);
  }, [enabled, userId]);

  // A page counts as opened once it has stayed open a moment: the worker's own
  // fetch of it then doesn't compete with the page still loading, and a page
  // only passed through isn't kept.
  useEffect(() => {
    if (!enabled || offline) return;
    const timer = setTimeout(() => void rememberForOffline(pathname), REMEMBER_AFTER_MS);
    return () => clearTimeout(timer);
  }, [enabled, offline, pathname]);

  if (!offline) return null;
  return (
    <p
      role="status"
      className="flex items-center justify-center gap-2 bg-accent-soft px-4 py-2 text-center text-sm text-ink print:hidden"
    >
      <Icon icon={CloudOff} size="sm" className="shrink-0 text-accent" />
      {t('offline.banner')}
    </p>
  );
}
