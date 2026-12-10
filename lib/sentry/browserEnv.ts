/**
 * What the browser's Sentry SDK learns at build time, inlined by `next.config.ts`
 * (`env`), so a deployment needs one variable, `SENTRY_DSN`, for both halves.
 *
 * The DSN is public by design (every visitor's browser holds it), so handing the
 * server's value to the browser bundle exposes nothing new. The environment is
 * Vercel's `VERCEL_ENV`; empty locally, in CI and in E2E, which keeps the browser
 * SDK off there even with a DSN set (`lib/sentry/config.ts`).
 *
 * No imports: `next.config.ts` loads this before the `@/` alias exists.
 */
export function sentryBrowserEnv(env: Record<string, string | undefined>): {
  NEXT_PUBLIC_SENTRY_DSN: string;
  NEXT_PUBLIC_SENTRY_ENVIRONMENT: string;
} {
  return {
    NEXT_PUBLIC_SENTRY_DSN: env.SENTRY_DSN?.trim() ?? '',
    NEXT_PUBLIC_SENTRY_ENVIRONMENT: env.VERCEL_ENV?.trim() ?? '',
  };
}
