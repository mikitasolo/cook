import 'server-only';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import type { Db } from './client';
import * as schema from './schema';

/**
 * Where local dev keeps its database: per checkout, gitignored. `PGLITE_DIR`
 * points elsewhere (E2E uses a fresh one per run).
 */
// The turbopackIgnore hints keep the build from tracing the whole project into
// the server output: these paths are only opened locally, never on Vercel.
export const LOCAL_DB_DIR = path.resolve(
  /*turbopackIgnore: true*/ process.env.PGLITE_DIR || path.join('.data', 'pglite')
);
export const MIGRATIONS_DIR = path.join(
  /*turbopackIgnore: true*/ process.cwd(),
  'db',
  'migrations'
);

/**
 * Local development only: a PGlite database on disk, brought up to the latest
 * migration on open, so pulling a branch with a new migration just works.
 * Deployed databases are never migrated implicitly (`npm run db:migrate`).
 */
export async function openLocalDb(): Promise<Db> {
  mkdirSync(LOCAL_DB_DIR, { recursive: true });
  const client = new PGlite(LOCAL_DB_DIR);
  const db = drizzle({ client, schema });
  await migrate(db, { migrationsFolder: MIGRATIONS_DIR });
  return db as unknown as Db;
}
