import 'server-only';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import * as schema from './schema';

/**
 * The app's database: Neon Postgres when `DATABASE_URL` is set (staging,
 * production, or a developer pointing at a Neon branch), otherwise a local
 * PGlite under `.data/` so a fresh checkout runs with nothing to set up.
 *
 * Every query goes through `getDb()`; API tests mock this module with an
 * in-memory database (test/db.ts).
 */
export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

// Kept on globalThis, not in a module variable: Next bundles route handlers
// and pages separately, so a module-level cache would give each bundle its own
// connection. For PGlite that meant two databases on one folder, neither seeing
// the other's writes (a session created by the sign-in callback was missing on
// the page it redirected to).
const cache = globalThis as typeof globalThis & { __cookDb?: Promise<Db> };

export function getDb(): Promise<Db> {
  cache.__cookDb ??= connect().catch((error: unknown) => {
    cache.__cookDb = undefined; // let the next request retry instead of caching the failure
    throw error;
  });
  return cache.__cookDb;
}

async function connect(): Promise<Db> {
  const url = process.env.DATABASE_URL?.trim();
  if (url) {
    const { Pool } = await import('@neondatabase/serverless');
    const { drizzle } = await import('drizzle-orm/neon-serverless');
    return drizzle({ client: new Pool({ connectionString: url }), schema }) as unknown as Db;
  }
  if (process.env.VERCEL_ENV) {
    // A deployment must never quietly fall back to a throwaway local database.
    // (A local production build, as E2E runs, may: it's still a local machine.)
    throw new Error('DATABASE_URL is not set');
  }
  const { openLocalDb } = await import('./local');
  return openLocalDb();
}
