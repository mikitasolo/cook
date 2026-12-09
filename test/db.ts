import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { afterAll, beforeAll, beforeEach } from 'vitest';
import type { Db } from '@/db/client';
import * as schema from '@/db/schema';

const MIGRATIONS_DIR = path.join(process.cwd(), 'db', 'migrations');

let client: PGlite | undefined;
let db: Db | undefined;

/**
 * The test database: an in-memory PGlite per test file, migrated like a real
 * one. API tests mock `@/db/client` to answer it:
 *
 *   vi.mock('@/db/client', async () => (await import('../db')).mockDbClient());
 *   setupTestDb();
 *
 * Every table is emptied before each test.
 */
export function testDb(): Db {
  if (!db) throw new Error('setupTestDb() has not run in this file');
  return db;
}

export function mockDbClient() {
  return { getDb: async () => testDb() };
}

export function setupTestDb() {
  beforeAll(async () => {
    client = new PGlite();
    db = drizzle({ client, schema }) as unknown as Db;
    await migrate(drizzle({ client }), { migrationsFolder: MIGRATIONS_DIR });
  });

  beforeEach(async () => {
    if (client) await truncateAll(client);
  });

  afterAll(async () => {
    await client?.close();
    client = undefined;
    db = undefined;
  });
}

async function truncateAll(pg: PGlite) {
  const { rows } = await pg.query<{ tablename: string }>(
    "select tablename from pg_tables where schemaname = 'public'"
  );
  const tables = rows.map((row) => `"${row.tablename}"`);
  if (tables.length > 0) await pg.exec(`truncate ${tables.join(', ')} restart identity cascade`);
}
