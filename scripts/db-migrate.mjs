#!/usr/bin/env node
// Applies pending migrations from db/migrations.
//
//   npm run db:migrate          the database in DATABASE_URL (a Neon branch)
//   npm run db:migrate          with no DATABASE_URL: the local PGlite in .data/
//
// Deployed databases are migrated by the operator, by hand, before the deploy
// that needs the new schema (AGENTS.md). Never wired into the build.
import path from 'node:path';

const migrationsFolder = path.join(process.cwd(), 'db', 'migrations');
const url = process.env.DATABASE_URL?.trim();

if (url) {
  const { Pool } = await import('@neondatabase/serverless');
  const { drizzle } = await import('drizzle-orm/neon-serverless');
  const { migrate } = await import('drizzle-orm/neon-serverless/migrator');
  const pool = new Pool({ connectionString: url });
  try {
    await migrate(drizzle({ client: pool }), { migrationsFolder });
    console.log(`Migrated ${new URL(url).host}.`); // host only: never print credentials
  } finally {
    await pool.end();
  }
} else {
  const { mkdirSync } = await import('node:fs');
  const { PGlite } = await import('@electric-sql/pglite');
  const { drizzle } = await import('drizzle-orm/pglite');
  const { migrate } = await import('drizzle-orm/pglite/migrator');
  const dir = path.join(process.cwd(), '.data', 'pglite');
  mkdirSync(dir, { recursive: true });
  const client = new PGlite(dir);
  try {
    await migrate(drizzle({ client }), { migrationsFolder });
    console.log('Migrated the local database (.data/pglite).');
  } finally {
    await client.close();
  }
}
