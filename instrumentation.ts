import * as Sentry from '@sentry/nextjs';
import { sentryOptions } from '@/lib/sentry/config';

/**
 * Server and edge error reporting (Sentry), on only with `SENTRY_DSN` on a
 * Vercel deployment: see `lib/sentry/config.ts`.
 */
export function register() {
  const options = sentryOptions({ dsn: process.env.SENTRY_DSN, vercelEnv: process.env.VERCEL_ENV });
  if (options) Sentry.init(options);
}

/** Errors thrown while rendering, in route handlers and in server actions. */
export const onRequestError = Sentry.captureRequestError;
