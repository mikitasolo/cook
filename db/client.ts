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

let dbPromise: Promise<Db> | undefined;

export function getDb(): Promise<Db> {
  dbPromise ??= connect().catch((error: unknown) => {
    dbPromise = undefined; // let the next request retry instead of caching the failure
    throw error;
  });
  return dbPromise;
}

async function connect(): Promise<Db> {
  const url = process.env.DATABASE_URL?.trim();
  if (url) {
    const { Pool } = await import('@neondatabase/serverless');
    const { drizzle } = await import('drizzle-orm/neon-serverless');
    return drizzle({ client: new Pool({ connectionString: url }), schema }) as unknown as Db;
  }
  if (process.env.VERCEL_ENV || process.env.NODE_ENV === 'production') {
    // A deployment must never quietly fall back to a throwaway local database.
    throw new Error('DATABASE_URL is not set');
  }
  const { openLocalDb } = await import('./local');
  return openLocalDb();
}
