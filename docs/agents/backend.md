# Backend & platform

## Security headers

`next.config.ts` sets a Content-Security-Policy and the usual hardening headers on every route. A new third-party origin (analytics, error monitoring, an image host) is added there deliberately, only where it's used, with a comment saying why.

## Database

- **One entry point.** Every query goes through `getDb()` (`db/client.ts`), one connection per process kept on `globalThis` (route handlers and pages are separate bundles; per-module caches opened PGlite twice): Neon over its serverless driver when `DATABASE_URL` is set, else (local dev only) a PGlite in `.data/pglite`, migrated on open. A deployment without `DATABASE_URL` fails loudly instead of falling back.
- **Schema** is Drizzle in `db/schema/` (one file per area, re-exported from `index.ts`), snake_case column names, `text` ids from `crypto.randomUUID()`, `timestamptz` timestamps.
- **Migrations** are generated (`npm run db:generate`), reviewed and committed SQL in `db/migrations/`; never hand-edit one that has reached `staging`, add a new one. They must be safe to run before the deploy that needs them (add columns nullable or with a default, backfill, then tighten in a later migration). The PR's "Manual steps" says a migration is due; the operator runs `npm run db:migrate` against each environment.
- **Integrity in the database**: uniqueness, foreign keys and `on delete` behaviour are constraints, not application checks. Multi-row writes that must succeed together go in `db.transaction`.
- **`/api/health`** answers `{ ok }` after a `select 1`, and nothing about why it failed.

## Dates

A date a person picks (the day a dish was cooked) is a calendar date stored as `YYYY-MM-DD` (`date` in Postgres), never a timestamp: it must read the same in every time zone. Timestamps (`created_at`, `updated_at`) are `timestamptz`, in UTC.

## Dependencies

- **`npm audit --omit=dev --audit-level=high`** must be clean for a PR that changes `package.json` / `package-lock.json` (run by hand: it needs the network, so it isn't in `verify`).
- **`overrides`** in `package.json`, each with why:
  - `nodemailer: $nodemailer` — Auth.js (`@auth/core`, `next-auth`) pins an old nodemailer with high-severity advisories; this makes the whole tree use our own (10.6.5+). Drop it once Auth.js depends on a fixed version.
