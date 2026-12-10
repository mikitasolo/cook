# Backend & platform

## Security headers

`next.config.ts` sets a Content-Security-Policy and the usual hardening headers on every route. A new third-party origin (analytics, error monitoring, an image host) is added there deliberately, only where it's used, with a comment saying why. Today: `https://challenges.cloudflare.com` for scripts and frames (Turnstile). Sentry needs none: the browser reports to our own `/sentry-tunnel`.

## Rate limits

- **One module**, `lib/rateLimit.ts`: `rateLimit(name, key)` against a sliding window in **Upstash Redis** (`UPSTASH_REDIS_REST_*` or `KV_REST_API_*`). Unset (local dev, tests, E2E) → off, and a deployment logs that once. Limiters (`LIMITS`): `signInEmail` 3 / 15 min and `signInIp` 10 / 15 min (the sign-in action), `upload` 30 / 10 min per person (`POST /api/photos`, before the body is read), `inviteJoin` 20 / 10 min per person (both join actions, before the link is looked up; the page shows "busy" and keeps the token), `errorReport` 60 / 10 min per IP (`/sentry-tunnel`), `recipeImport` 20 / 10 min per person (`importRecipeAction`, after the cookbook check and before the page is fetched).
- **Failure policy per limiter**: when Redis throws or doesn't answer in 2 s, sign-in fails **closed** (no email flood through a blip) and the rest fail **open** (family isn't locked out).
- **Keys**: built with `userKey` / `ipKey` / `emailKey` (a wrong kind for the limiter is a type error) and **hashed before they reach Redis**; an address is keyed on its inbox (`+tags` dropped, Gmail's dots too) and an IPv6 address on its /64, so the store holds no address or IP. Log lines (`rate_limited`, `rate_limit_store_error`) name the limiter and key kind, never a key. IP is the first `x-forwarded-for` hop (Vercel sets it).
- **A new abusable surface** (sends something, stores something, or reaches other people) gets a limiter here, with a test that a refused request does nothing.

## Error monitoring (Sentry)

- **`@sentry/nextjs`, errors only**: server (`instrumentation.ts`, with `onRequestError` for render, route and action errors) and browser (`instrumentation-client.ts`). No tracing (no sample rate, and the build leaves tracing code out), no session replay, no logs, no release-health sessions (`withoutSessions`). One options builder, `sentryOptions` (`lib/sentry/config.ts`).
- **Off unless configured and deployed**: on only with a DSN (`SENTRY_DSN` server, `NEXT_PUBLIC_SENTRY_DSN` browser) **and** `VERCEL_ENV` `production` / `preview` (the browser gets it as `NEXT_PUBLIC_SENTRY_ENVIRONMENT`, inlined by `next.config.ts`). Local dev, tests, CI and E2E never report, even with a DSN in `.env.local`.
- **Privacy**: `dataCollection` turns off every category the SDK would collect (user, cookies, headers, bodies, query strings, local variables; v11 replaced `sendDefaultPii` with it), and every event and breadcrumb passes `lib/sentry/scrub.ts` (`beforeSend`, `beforeSendTransaction`, `beforeBreadcrumb`): the request keeps only its method and path (no cookies, headers, body, query or fragment, so never an invite token), the user only their id, and every other string has emails replaced, URLs cut at `?` / `#` and a failed query's `params:` removed; DOM breadcrumbs (`ui.*`, whose selectors quote `aria-label`s) are dropped; values under sensitive keys (cookie, token, secret, password, email, session…) are replaced whole. A new kind of data on an event gets a case in `test/unit/sentryScrub.test.ts`. Don't call `Sentry.setUser` with more than an id, and don't attach request bodies or form data to an event.
- **Tunnel**: the browser posts to `/sentry-tunnel` (`app/sentry-tunnel/route.ts`, the path the SDK expects, so a Vercel build doesn't generate its own), which forwards a fresh request with the envelope alone (the SDK's forwarder would pass on the visitor's IP, user agent and referer) and only for our server DSN, so both DSN variables hold the same value. 404 while server Sentry is off, 1 MB cap, rate-limited (`errorReport`). The CSP needs no Sentry origin.
- **Source maps** upload only when `SENTRY_AUTH_TOKEN` (with `SENTRY_ORG`, `SENTRY_PROJECT`) is set at build time, and the browser maps are deleted from the output after upload; without it the build skips source maps and passes.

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
  - `zod: $zod` — `@vercel/blob` → `@vercel/oidc` → `@vercel/cli-config` pins a zod below 4.6.6 (GHSA-mrhx-c7xc-m3w5); this makes the tree use our own. Drop it once that chain moves on.
  - `nodemailer: $nodemailer` — Auth.js (`@auth/core`, `next-auth`) pins an old nodemailer with high-severity advisories; this makes the whole tree use our own (10.6.5+). Drop it once Auth.js depends on a fixed version.

## Photos

- **One pipeline** (`lib/photos/`): `POST /api/photos` takes one file (10 MB max), `processPhoto` sniffs its real format from the bytes (`sniffPhotoFormat`: JPEG, PNG, WebP, AVIF only; SVG and everything else refused before sharp reads anything), confirms sharp's decoder agrees, then turns it upright, caps it at 2000 px, and re-encodes it as WebP with **all metadata dropped** (EXIF, GPS, camera). sharp is loaded lazily and, process-wide, **every libvips loader is blocked except those four** (`sharp.block` / `unblock`), so nothing reaches librsvg, PDF or TIFF parsers. 50 MP input cap.
- **Ownership by row, not URL**: each file is a `photos` row (uploader, `recipe_id` null until saved). A recipe save attaches photos **by id** inside the save's transaction (`setRecipePhotos`): only the uploader's own unattached photos or ones already on this recipe; anything else refuses the whole save. Order is position (0 = cover), 11 max. Photos taken off are deleted and their files freed **after** the transaction commits.
- **Freeing files**: deleting a recipe or a cookbook collects its photo URLs first, deletes (rows cascade), then frees the files. Freeing is best-effort (`remove` logs a count, never a URL). A removed or discarded unsaved upload is handed back with `DELETE /api/photos/[id]` (own and unattached only, same answer either way). A closed tab still leaves orphans: COOK-25.
- **Storage** (`getPhotoStorage`): Vercel Blob (`BLOB_STORE_ID` with the deployment's OIDC token, as connecting the store sets up, or a `BLOB_READ_WRITE_TOKEN`; public, key `uploads/<userId>/<uuid>.webp`, no random suffix) when either is set; locally a folder (`.data/uploads`, `LOCAL_UPLOADS_DIR`; E2E uses `.data/e2e/uploads`) served by `/api/local-uploads/…`, which 404s on any deployment and for any key not matching `PHOTO_KEY`. A deployment with neither throws. Local dev and E2E never write to the real store.
- **Quota**: 500 MB of stored photo bytes per uploader (`USER_PHOTO_QUOTA_BYTES`).
- **sharp on Vercel**: libvips is shipped by hand with `/api/photos` (`outputFileTracingIncludes` in `next.config.ts`), since Next traces sharp's binding but not the library it links (Wishlist's WIS-156). Only Linux builds show a miss, so smoke an upload on `staging` after any change to it.
- **Display**: `next/image` only, from our Blob host's `uploads/` or `/api/local-uploads` (`images` in `next.config.ts`).
