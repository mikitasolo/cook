'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef } from 'react';

/** How many of this tab's latest server renders are remembered: Back rarely goes further. */
const REMEMBERED = 50;
/** The server renders this tab has already shown, by `renderId`, oldest first. */
const shown: string[] = [];

/**
 * Asks the server for a fresh copy of the page when the browser shows one it
 * kept from before, so state that changed meanwhile (the home shelf's unread
 * dot, COOK-48) isn't stale after Back:
 *
 * - The router reuses a page's last render on Back / Forward. Each server
 *   render passes a new `renderId`, so mounting with one this tab has already
 *   shown means that render is a restored copy.
 * - The browser's own back/forward cache restores the whole document
 *   (`pageshow` with `persisted`) without mounting anything.
 *
 * A fresh navigation or a reload renders on the server anyway: no refresh.
 * Offline, the kept copy stays: a refresh would fail and send the person to
 * the offline page instead.
 */
export function RefreshWhenRestored({ renderId }: { renderId: string }) {
  const router = useRouter();
  // Strict Mode runs an effect twice on one mount: only the first counts.
  const handled = useRef<string | null>(null);

  useEffect(() => {
    if (handled.current === renderId) return;
    handled.current = renderId;
    if (shown.includes(renderId)) {
      if (navigator.onLine) router.refresh();
      return;
    }
    shown.push(renderId);
    if (shown.length > REMEMBERED) shown.shift();
  }, [renderId, router]);

  useEffect(() => {
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted && navigator.onLine) router.refresh();
    };
    window.addEventListener('pageshow', onPageShow);
    return () => window.removeEventListener('pageshow', onPageShow);
  }, [router]);

  return null;
}
