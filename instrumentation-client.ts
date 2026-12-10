import * as Sentry from '@sentry/nextjs';
import { SENTRY_TUNNEL_PATH, sentryOptions, withoutSessions } from '@/lib/sentry/config';

/**
 * Browser error reporting (Sentry), on only with `SENTRY_DSN` in a Vercel build:
 * see `lib/sentry/config.ts`. `next.config.ts` inlines that DSN and `VERCEL_ENV`
 * as `NEXT_PUBLIC_SENTRY_DSN` / `NEXT_PUBLIC_SENTRY_ENVIRONMENT`
 * (`lib/sentry/browserEnv.ts`); neither is set by hand.
 *
 * Events go to our own origin (`tunnel`), which forwards them to Sentry without
 * the visitor's cookies or IP, so the CSP needs no Sentry origin and ad blockers
 * don't drop them. No replay or tracing integrations are added, and the
 * release-health one is removed.
 */
const options = sentryOptions({
  dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
  vercelEnv: process.env.NEXT_PUBLIC_SENTRY_ENVIRONMENT,
});
if (options) {
  Sentry.init({ ...options, tunnel: SENTRY_TUNNEL_PATH, integrations: withoutSessions });
}
