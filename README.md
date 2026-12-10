# Cook

A private cookbook for your family: save recipes with their ingredients, steps and photos, share a cookbook with the people you cook for, and keep a log of every time a dish is made and how it turned out.

## Features

- Sign in with a magic link (no passwords); pick the name your family sees on first sign-in
- Cookbooks: start with one, make more, rename, delete (typing the name to confirm); see the ones shared with you
- Recipes: ingredients with sections, steps, times, servings, notes and a source; paste a whole ingredient list or method and it's split into lines; reorder by drag, keyboard or menu; tick off ingredients while cooking
- Import a recipe from a web page: paste a link and the form fills in from the page's recipe data, its photo included (copied to Cook, never linked), for you to check before saving
- Photos: a cover and up to 10 more per recipe, re-encoded on upload with location and camera data removed; up to 3 on each cook log entry; uploads never saved onto a recipe or an entry are swept after a week
- Tags on recipes (suggested from the cookbook's own); filter a cookbook by tag and sort by name, newest, last cooked or rating; search every cookbook you can open by name, ingredient or tag (Russian and English, ё = е)
- Sharing: the owner makes an invite link (can view, or can also edit), sends it in any chat; people sign up through it and join. The owner changes roles, removes people and turns links off; members can leave
- Recent activity on a shared cookbook's page: the last 10 recipes added, cooks logged (with the rating) and people who joined, by display name
- An unread dot on the home shelf when someone else added a recipe, logged a cook or joined a cookbook since you last opened it
- Cook mode: a full-screen, one-step-at-a-time view of a recipe (`/recipes/<id>/cook`) with big type, ← / → or swipe to move, ingredient ticks, one-tap timers for durations in a step, the screen kept awake where the browser allows, and "I cooked this" at the end
- Scale and convert: change the servings on a recipe (or in cook mode) and the quantities follow, in nice fractions; view units as written, metric or US. Display only: the saved recipe never changes
- Print a recipe: a clean black-on-white page with just the title, servings, ingredients and method, as scaled on screen
- Shopping list: add a recipe's ingredients (at the servings on screen) to your own list, saved to your account so it's on every device you sign in on, merging the same ingredient in the same unit; tick off, clear ticked, clear all (`/shopping-list`)
- Copy a recipe to another cookbook you can add recipes to (yours, or one shared with you as an editor), from the recipe page's menu: a new, independent recipe with its own copies of the photos; the cook log stays with the original
- Cook log: "I cooked this" with the date, a 1–5 rating, notes and up to 3 photos of how it came out; every recipe keeps its history (who, when, how it went), times cooked and average rating, also shown on its card
- Your account (`/account`, from the account menu): download your own data as a JSON file (your profile, the cookbooks you own with every recipe and cook log, what you added to cookbooks shared with you, your favorites and “want to cook” marks, the meals you planned, and your shopping list; photos as links), or delete your account by typing “delete my account”. Deleting removes the cookbooks you own, for everyone in them, with their photos; recipes and cooks you added to other people's cookbooks stay, shown as by “Someone”; you're signed out everywhere
- Favorites and "want to cook": your own marks on any recipe you can open, never shown to anyone else; filter a cookbook or search by them, and see what you want to cook next on the home page
- Meal plan: put recipes on the days of a week, just for you or shared with everyone in the recipe's cookbook, mark a planned day cooked in one tap, and send the week's ingredients to the shopping list
- Weekly email (off until you turn it on in your account): every Sunday morning, what other people added, cooked and who joined in the cookbooks you share, by display name, in your interface language; nothing is sent in a quiet week, and every email has a link that turns it off without signing in
- Light, dark or system theme
- English or Russian interface (switch in the account menu; defaults to the browser's language)
- Installable: add Cook to a phone's home screen or install it on desktop; it opens in its own window with the Cook icon. Recipes you open are kept on that device to read offline (up to 60, for 30 days; never lists, search or anything you didn't open), with an offline page listing them; signing out or deleting your account wipes them (a small hand-written service worker, `public/sw.js`, registered only for a signed-in person)
- Abuse protection: rate limits on sign-in links, photo uploads, invite links, recipe imports and data exports; a Cloudflare Turnstile bot check on sign-in
- Error monitoring with Sentry (server and browser), scrubbed of emails, cookies, request data and invite tokens before anything is sent

More is being built. The plan lives in Linear, project **Cook v1** (team Cook).

## Tech stack

- **Next.js 16** (App Router) and **React 19**, **TypeScript** (strict)
- **Tailwind CSS v4** with Cook's own tokens (light and dark), Literata + Onest via `next/font`, Lucide icons
- **Vitest** + React Testing Library for unit, component and API tests; **Playwright** (+ axe) for end-to-end
- **Postgres** with **Drizzle ORM**: Neon (free tier) when deployed, **PGlite** (Postgres in WebAssembly) locally and in tests, so nothing needs Docker
- **Auth.js v5** magic-link sign-in with database sessions (Drizzle adapter), email through **Nodemailer**
- **Vercel Blob** for photos (a local folder in development), re-encoded with **sharp**
- **Upstash Redis** for rate limits and **Cloudflare Turnstile** on sign-in (both off until configured)
- **Sentry** (`@sentry/nextjs`) for errors only, through our own `/sentry-tunnel` (off until configured, and always off locally)
- Hosted on **Vercel**, Frankfurt (see [Deploying](#deploying))

## Prerequisites

- Node.js 24 and npm

## Local setup

```bash
git clone git@github.com:mikitasolo/cook.git
cd cook
npm ci
git config core.hooksPath .githooks   # pre-push runs the quick checks
npm run dev                            # http://localhost:3500
```

In an extra git worktree, run `scripts/workspace-setup.sh` from its root instead: it installs, fetches Playwright's browser, turns on the hooks and gives the worktree its own port.

## Environment variables

`.env.example` lists them; copy it to `.env.local`.

| Variable                                                              | Needed                             | What it is                                                                                                                  |
| --------------------------------------------------------------------- | ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`                                                        | Deployments; optional locally      | Postgres connection string (a Neon branch). Unset → local PGlite                                                            |
| `AUTH_SECRET`                                                         | Deployments; optional locally      | Auth.js signing secret (`openssl rand -base64 32`)                                                                          |
| `EMAIL_TRANSPORT`                                                     | No                                 | `console` (local default: print emails, send nothing) or `smtp` (deployed default)                                          |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_SECURE` | With `smtp`                        | The mail server for sign-in emails                                                                                          |
| `EMAIL_FROM`                                                          | Deployments                        | Sender, e.g. `Cook <cook@example.com>`                                                                                      |
| `BLOB_STORE_ID` or `BLOB_READ_WRITE_TOKEN`                            | Deployments; unset locally         | Vercel Blob store for photos (connecting the store sets the ID). Unset → `.data/uploads`                                    |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`                  | Deployments; unset locally         | Redis for rate limits (or the `KV_REST_API_*` pair Vercel's integration sets). Unset → off                                  |
| `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY`                          | Deployments; unset locally         | Cloudflare Turnstile on sign-in: both or neither. Unset → off                                                               |
| `SENTRY_DSN`                                                          | Deployments; unset locally         | Sentry error reporting, server and browser (the build inlines it for the browser). Unset → off; always off outside Vercel   |
| `SENTRY_AUTH_TOKEN`, `SENTRY_ORG`, `SENTRY_PROJECT`                   | Optional, build only               | Upload source maps to Sentry at build time. Unset → the build skips source maps                                             |
| `CRON_SECRET`                                                         | Production; unset locally          | Bearer token Vercel Cron sends to `/api/cron/*` (daily sweep of unsaved uploads, Sunday weekly email). Unset → off          |
| `VERCEL_PROJECT_PRODUCTION_URL`                                       | Set by Vercel itself; never set it | The production domain the weekly email links to (Vercel's system variable). Unset (locally) → the cron request's own origin |

**Signing in locally**: run `npm run dev`, enter any email on `/sign-in`, and open the link the dev server prints to its terminal.

## Database

Schema lives in `db/schema/`, migrations in `db/migrations/` (SQL, generated, committed).

- **Locally, with no `DATABASE_URL`**: the app opens a PGlite database in `.data/pglite` (gitignored, one per checkout) and brings it up to the latest migration on first use. Delete the folder to start over.
- **Against Neon**: set `DATABASE_URL` to a Neon branch's connection string (make a dev branch; never point local dev at production).
- **Changing the schema**: edit `db/schema/`, run `npm run db:generate`, review and commit the SQL it writes.
- **Applying migrations**: `npm run db:migrate` migrates whatever `DATABASE_URL` points at (or the local PGlite). Deployed databases are migrated by the operator, by hand, before the deploy that needs them; the build never migrates.

## Scripts

| Script                    | What it does                                                      |
| ------------------------- | ----------------------------------------------------------------- |
| `npm run dev`             | Dev server on this checkout's port (`scripts/dev-port.mjs`)       |
| `npm run build`           | Production build                                                  |
| `npm run verify`          | lint, format check, typecheck, tests with coverage, build         |
| `npm run lint`            | ESLint                                                            |
| `npm run format`          | Prettier (write); `format:check` only checks                      |
| `npm test`                | Vitest once; `test:watch` watches, `test:cov` adds coverage       |
| `npm run test:e2e`        | Playwright against a production build on this checkout's E2E port |
| `npm run db:generate`     | Write a SQL migration from changes in `db/schema/`                |
| `npm run db:migrate`      | Apply pending migrations to `DATABASE_URL` (or the local PGlite)  |
| `npm run release`         | Fast-forward `main` to `staging` and tag it (operator only)       |
| `npm run release:preview` | What the next release ships, and its tag                          |
| `npm run check:trace`     | After a build: sharp's native library ships with the upload route |
| `npm run smoke`           | Read-only checks against a deployment: `npm run smoke -- <url>`   |

## Deploying

Vercel project `cook` (region `fra1`), connected to this repository. `vercel.json` lets only two branches build:

| Branch    | Vercel environment | URL                                     | Database (Neon, Frankfurt) |
| --------- | ------------------ | --------------------------------------- | -------------------------- |
| `staging` | Preview            | the Vercel URL for the `staging` branch | Preview branch             |
| `main`    | Production         | https://cook.mikitasolo.co              | Production branch          |

Environment variables live in Vercel, never in the repo: `DATABASE_URL` (Neon integration), `BLOB_STORE_ID` (Blob store connected to the project), `AUTH_SECRET` (a different value per environment), `SMTP_*` and `EMAIL_FROM` (Wishlist's mail account, sending as `Cook <mikita@mikitasolo.co>`), `UPSTASH_REDIS_REST_*` or `KV_REST_API_*` (Wishlist's Upstash Redis database, connected through Vercel; Cook's keys start with `cook:`), `TURNSTILE_*` (a Cloudflare Turnstile widget for the app's hostnames), `SENTRY_*` (a Sentry project; the auth token only for source maps) and `CRON_SECRET` (any long random string, e.g. `openssl rand -base64 32`; Vercel Cron sends it to the cron routes in `vercel.json`).

**Shipping to staging**: squash-merge a PR into `staging`. If it adds a migration, apply it to the Preview database first (`DATABASE_URL=<preview> npm run db:migrate`). Then `npm run smoke -- <staging URL>`.

**Releasing to production** (operator):

1. Apply any new migrations to the production database: `DATABASE_URL=<production> npm run db:migrate`. Migrations only add; old code keeps working on the new schema.
2. `npm run release:preview` to see what ships and its tag, then `npm run release`: it fast-forwards `main` to `staging` and pushes a `release-YYYY-MM-DD` tag in one atomic push (never forces).
3. Vercel deploys `main`; `release-notify.yml` posts the changelog to Telegram and moves the closed Linear issues to Done.
4. When Vercel finishes, `npm run smoke -- https://cook.mikitasolo.co`.

**Rolling back**: promote the previous `release-*` tag's deployment with Vercel's Instant Rollback. Fix forward on `staging`; never rewrite `main`.

## Development workflow

See [AGENTS.md](AGENTS.md): Linear issues, one worktree and PR per issue into `staging`, squash merges, `main` fast-forwarded on release.
