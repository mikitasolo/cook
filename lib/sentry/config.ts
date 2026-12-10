import type { BrowserOptions, NodeOptions } from '@sentry/nextjs';
import { scrubBreadcrumb, scrubEvent } from './scrub';

/**
 * Error reporting with Sentry, shared by the browser (`instrumentation-client.ts`)
 * and the server and edge runtimes (`instrumentation.ts`). Pure: each caller
 * passes in its own DSN and Vercel environment.
 *
 * - **Off** unless a DSN is set **and** this is a Vercel deployment (Preview or
 *   Production): never in local dev, tests or E2E, even with a DSN in `.env.local`.
 * - **Errors only**: no tracing (no sample rate is set, and the build drops the
 *   tracing code), no session replay, no logs, no release-health sessions
 *   (`withoutSessions`).
 * - **Nothing personal collected** (`DATA_COLLECTION`), and every event and
 *   breadcrumb passes through `lib/sentry/scrub.ts` on its way out.
 */

/** Where the browser sends its events: our own origin (`app/sentry-tunnel/route.ts`). */
export const SENTRY_TUNNEL_PATH = '/sentry-tunnel';

/** The Sentry environment for a `VERCEL_ENV`, or null where Sentry stays off. */
export function sentryEnvironment(vercelEnv: string | undefined): 'production' | 'preview' | null {
  const value = vercelEnv?.trim();
  return value === 'production' || value === 'preview' ? value : null;
}

/**
 * What the SDK may collect on its own: nothing that identifies a person or
 * carries their content. SDK v11 replaced `sendDefaultPii` with `dataCollection`,
 * whose defaults collect almost everything, so every category is turned off here.
 */
export const DATA_COLLECTION = {
  userInfo: false,
  cookies: false,
  httpHeaders: false,
  httpBodies: [],
  urlQueryParams: false,
  databaseQueryData: false,
  queues: false,
  stackFrameVariables: false,
  graphQL: { document: false, variables: false },
  genAI: { inputs: false, outputs: false },
  mcp: { inputs: false, outputs: false },
} satisfies NodeOptions['dataCollection'];

/**
 * Drops the browser's release-health integration, which would post a session
 * envelope on every page load: not an error, not scrubbed by `beforeSend`, and a
 * spend of the tunnel's rate limit and the Sentry quota.
 */
export function withoutSessions<I extends { name: string }>(integrations: I[]): I[] {
  return integrations.filter((integration) => integration.name !== 'BrowserSession');
}

type SharedOptions = Pick<
  NodeOptions & BrowserOptions,
  | 'dsn'
  | 'environment'
  | 'dataCollection'
  | 'beforeSend'
  | 'beforeSendTransaction'
  | 'beforeBreadcrumb'
  | 'sendClientReports'
>;

/** The `Sentry.init` options for one runtime, or null to leave Sentry off. */
export function sentryOptions(input: {
  dsn: string | undefined;
  vercelEnv: string | undefined;
}): SharedOptions | null {
  const dsn = input.dsn?.trim();
  const environment = sentryEnvironment(input.vercelEnv);
  if (!dsn || !environment) return null;
  return {
    dsn,
    environment,
    dataCollection: DATA_COLLECTION,
    beforeSend: (event) => scrubEvent(event),
    beforeSendTransaction: (event) => scrubEvent(event),
    beforeBreadcrumb: (breadcrumb) => scrubBreadcrumb(breadcrumb),
    sendClientReports: false,
  };
}
