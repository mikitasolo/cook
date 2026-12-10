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
      setTarget({ kind: 'link', href: url.pathname + url.search + url.hash });
    };

    // Back needs a step to land on: one copy of this entry, so back stays on the page.
    if (!sentinel.current) {
      sentinel.current = true;
      window.history.pushState(window.history.state, '', window.location.href);
    }
    const onPop = () => {
      if (saving.current || !guarded.current) return;
      setTarget({ kind: 'back' });
    };

    document.addEventListener('click', onClick, true);
    window.addEventListener('popstate', onPop);
    return () => {
      document.removeEventListener('click', onClick, true);
      window.removeEventListener('popstate', onPop);
    };
  }, [active, saving]);

  const request = useCallback((href: string) => setTarget({ kind: 'link', href }), []);
  const stay = useCallback(() => {
    // Back already moved off the sentinel: put it back.
    setTarget((current) => {
      if (current?.kind === 'back') {
        window.history.pushState(window.history.state, '', window.location.href);
      }
      return null;
    });
  }, []);
  const leave = useCallback(() => {
    guarded.current = false;
    if (target?.kind === 'link') router.push(target.href as never);
    else if (target?.kind === 'back') window.history.back();
    setTarget(null);
  }, [router, target]);

  return { target, request, stay, leave };
}
