import { defineConfig } from 'drizzle-kit';

// Only `drizzle-kit generate` uses this: it diffs db/schema against the last
// snapshot and writes a new SQL migration to db/migrations. Applying them is
// scripts/db-migrate.mjs (`npm run db:migrate`).
export default defineConfig({
  dialect: 'postgresql',
  schema: './db/schema/index.ts',
  out: './db/migrations',
});
