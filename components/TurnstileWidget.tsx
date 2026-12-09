'use client';

import { useEffect, useImperativeHandle, useRef, type Ref } from 'react';

/**
 * Cloudflare Turnstile's widget, from Cloudflare's own script (it must not be
 * bundled or proxied; `next.config.ts`'s CSP allows its origin for the script
 * and its iframe), rendered explicitly. No npm wrapper: the API is three calls.
 *
 * `appearance: 'interaction-only'`: invisible unless Cloudflare wants a click.
 * A token passes one check and expires after 5 minutes (Turnstile fetches a new
 * one itself); after spending one, the caller asks for a fresh one with `reset()`.
 *
 * The caller asks for the token when it submits (`getToken`), waiting a moment
 * if it's on its way. When none can come (the script didn't load, or nothing
 * arrived in time), it submits without one and the server decides: it refuses a
 * missing token unless Cloudflare is down for it too (`lib/turnstile.ts`).
 */

export const TURNSTILE_SCRIPT_URL =
  'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

interface RenderOptions {
  sitekey: string;
  action?: string;
  appearance?: 'always' | 'execute' | 'interaction-only';
  size?: 'normal' | 'flexible' | 'compact';
  theme?: 'auto' | 'light' | 'dark';
  'response-field'?: boolean;
  callback?: (token: string) => void;
  'expired-callback'?: () => void;
  'timeout-callback'?: () => void;
  'error-callback'?: () => void;
}

export interface TurnstileApi {
  render(container: HTMLElement, options: RenderOptions): string | null | undefined;
  reset(widgetId: string): void;
  remove(widgetId: string): void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

let scriptLoad: Promise<TurnstileApi> | null = null;

/** Loads Cloudflare's script once per page; a failed load is retried next time. */
export function loadTurnstile(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  if (!scriptLoad) {
    const script = document.createElement('script');
    scriptLoad = new Promise<TurnstileApi>((resolve, reject) => {
      script.src = TURNSTILE_SCRIPT_URL;
      script.async = true;
      script.onload = () =>
        window.turnstile ? resolve(window.turnstile) : reject(new Error('Turnstile did not load'));
      script.onerror = () => reject(new Error('Turnstile did not load'));
      document.head.appendChild(script);
    })
      .catch((error: unknown) => {
        script.remove();
        throw error;
      })
      .finally(() => {
        scriptLoad = null;
      });
  }
  return scriptLoad;
}

export interface TurnstileHandle {
  /** The current token, or the next one (waiting at most `timeoutMs`); null if none comes. */
  getToken(timeoutMs: number): Promise<string | null>;
  /** Drop the spent token and fetch a fresh one. */
  reset(): void;
}

export function TurnstileWidget({
  siteKey,
  action,
  onLoadError,
  ref,
}: {
  siteKey: string;
  /** Checked by the server too; up to 32 of `[A-Za-z0-9_-]`. */
  action: string;
  /** The check can't run here: the script didn't load (a blocker, offline) or render threw. */
  onLoadError?: () => void;
  ref?: Ref<TurnstileHandle>;
}) {
  const container = useRef<HTMLDivElement>(null);
  const widgetId = useRef<string | null>(null);
  const token = useRef<string | null>(null);
  /** No widget, so no token is ever coming. */
  const failed = useRef(false);
  const waiters = useRef(new Set<(token: string | null) => void>());
  const onLoadErrorRef = useRef(onLoadError);
  useEffect(() => {
    onLoadErrorRef.current = onLoadError;
  });

  useImperativeHandle(
    ref,
    () => ({
      getToken(timeoutMs) {
        if (token.current) return Promise.resolve(token.current);
        if (failed.current) return Promise.resolve(null);
        return new Promise<string | null>((resolve) => {
          const settle = (value: string | null) => {
            clearTimeout(timer);
            waiters.current.delete(settle);
            resolve(value);
          };
          const timer = setTimeout(() => settle(null), timeoutMs);
          waiters.current.add(settle);
        });
      },
      reset() {
        token.current = null;
        if (widgetId.current) window.turnstile?.reset(widgetId.current);
      },
    }),
    []
  );

  useEffect(() => {
    let cancelled = false;
    const pending = waiters.current;
    const settleAll = (value: string | null) => {
      for (const settle of [...pending]) settle(value);
    };
    const fail = () => {
      token.current = null;
      failed.current = true;
      settleAll(null);
      onLoadErrorRef.current?.();
    };
    const clearToken = () => {
      token.current = null;
    };

    loadTurnstile().then(
      (turnstile) => {
        if (cancelled || !container.current) return;
        try {
          widgetId.current =
            turnstile.render(container.current, {
              sitekey: siteKey,
              action,
              appearance: 'interaction-only',
              size: 'flexible',
              theme: document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light',
              // The token goes into the form data by hand, at submit.
              'response-field': false,
              callback: (value) => {
                token.current = value;
                settleAll(value);
              },
              // Turnstile retries by itself after these, so waiters keep waiting.
              'expired-callback': clearToken,
              'timeout-callback': clearToken,
              'error-callback': clearToken,
            }) ?? null;
        } catch {
          fail();
        }
      },
      () => {
        if (!cancelled) fail();
      }
    );
    return () => {
      cancelled = true;
      if (widgetId.current) window.turnstile?.remove(widgetId.current);
      widgetId.current = null;
      token.current = null;
      failed.current = false;
      settleAll(null);
    };
  }, [siteKey, action]);

  return <div ref={container} className="empty:hidden" />;
}
