'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';

/** Where a held leave was headed: a same-origin link, or the browser's back button. */
type Target = { kind: 'link'; href: string } | { kind: 'back' };

/**
 * While `active`, in-app navigation asks first: a click on a same-origin link (the header, the
 * account menu, Cancel…) or the browser's back button is held, `target` says where it was going,
 * and the caller shows its dialog. `leave()` carries on there, `stay()` drops it. Reload and tab
 * close are the caller's `beforeunload`. Programmatic navigation (a save redirecting) isn't
 * touched, and `saving` switches the guard off while a save is in flight.
 */
export function useLeaveGuard(active: boolean, saving: { current: boolean }) {
  const router = useRouter();
  const [target, setTarget] = useState<Target | null>(null);
  const guarded = useRef(active);
  const sentinel = useRef(false);
  const held = useRef<Target | null>(null);

  const hold = useCallback((next: Target | null) => {
    held.current = next;
    setTarget(next);
  }, []);

  useEffect(() => {
    guarded.current = active;
  }, [active]);

  useEffect(() => {
    if (!active) return;

    const onClick = (event: MouseEvent) => {
      if (saving.current || event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = (event.target as Element | null)?.closest?.('a[href]');
      if (!(anchor instanceof HTMLAnchorElement)) return;
      if (anchor.target && anchor.target !== '_self') return;
      if (anchor.hasAttribute('download')) return;
      const url = new URL(anchor.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      // A jump within this very page (an in-page anchor) keeps the form.
      if (url.pathname === window.location.pathname && url.search === window.location.search) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      hold({ kind: 'link', href: url.pathname + url.search + url.hash });
    };

    // Back needs a step to land on: one copy of this entry, so back stays on the page.
    // A pop uses it up, so it's pushed again whenever the guard switches on without one.
    if (!sentinel.current) {
      sentinel.current = true;
      window.history.pushState(window.history.state, '', window.location.href);
    }
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, [active, saving, hold]);

  // Always listening, so a back press while clean still counts the sentinel as used up.
  useEffect(() => {
    const onPop = () => {
      sentinel.current = false;
      if (saving.current || !guarded.current) return;
      hold({ kind: 'back' });
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [saving, hold]);

  const request = useCallback((href: string) => hold({ kind: 'link', href }), [hold]);
  const stay = useCallback(() => {
    // Back already used up the sentinel: put it back.
    if (held.current?.kind === 'back') {
      sentinel.current = true;
      window.history.pushState(window.history.state, '', window.location.href);
    }
    hold(null);
  }, [hold]);
  const leave = useCallback(() => {
    guarded.current = false;
    if (target?.kind === 'link') router.push(target.href as never);
    else if (target?.kind === 'back') window.history.back();
    hold(null);
  }, [router, target, hold]);

  return { target, request, stay, leave };
}
