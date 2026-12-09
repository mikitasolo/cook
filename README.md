# Cook

A private cookbook for your family: save recipes with their ingredients, steps and photos, share a cookbook with the people you cook for, and keep a log of every time a dish is made and how it turned out.

## Features

- Sign in with a magic link (no passwords); pick the name your family sees on first sign-in
- Cookbooks: start with one, make more, rename, delete (typing the name to confirm); see the ones shared with you
- Recipes: ingredients with sections, steps, times, servings, notes and a source; paste a whole ingredient list or method and it's split into lines; reorder by drag, keyboard or menu; tick off ingredients while cooking
- Photos: a cover and up to 10 more per recipe, re-encoded on upload with location and camera data removed
- Tags on recipes (suggested from the cookbook's own); filter a cookbook by tag and sort by name, newest, last cooked or rating; search every cookbook you can open by name, ingredient or tag (Russian and English, ё = е)
- Sharing: the owner makes an invite link (can view, or can also edit), sends it in any chat; people sign up through it and join. The owner changes roles, removes people and turns links off; members can leave
- Cook log: "I cooked this" with the date, a 1–5 rating and notes; every recipe keeps its history (who, when, how it went), times cooked and average rating, also shown on its card
- Light, dark or system theme

More is being built. The plan lives in Linear, project **Cook v1** (team Cook).

## Tech stack

- **Next.js 16** (App Router) and **React 19**, **TypeScript** (strict)
- **Tailwind CSS v4** with Cook's own tokens (light and dark), Literata + Onest via `next/font`, Lucide icons
- **Vitest** + React Testing Library for unit, component and API tests; **Playwright** (+ axe) for end-to-end
- **Postgres** with **Drizzle ORM**: Neon (free tier) when deployed, **PGlite** (Postgres in WebAssembly) locally and in tests, so nothing needs Docker
- **Auth.js v5** magic-link sign-in with database sessions (Drizzle adapter), email through **Nodemailer**
- **Vercel Blob** for photos (a local folder in development), re-encoded with **sharp**
- Hosted on **Vercel** (COOK-11)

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

| Variable                                                              | Needed                        | What it is                                                                         |
| --------------------------------------------------------------------- | ----------------------------- | ---------------------------------------------------------------------------------- |
| `DATABASE_URL`                                                        | Deployments; optional locally | Postgres connection string (a Neon branch). Unset → local PGlite                   |
| `AUTH_SECRET`                                                         | Deployments; optional locally | Auth.js signing secret (`openssl rand -base64 32`)                                 |
| `EMAIL_TRANSPORT`                                                     | No                            | `console` (local default: print emails, send nothing) or `smtp` (deployed default) |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_SECURE` | With `smtp`                   | The mail server for sign-in emails                                                 |
| `EMAIL_FROM`                                                          | Deployments                   | Sender, e.g. `Cook <cook@example.com>`                                             |
| `BLOB_READ_WRITE_TOKEN`                                               | Deployments; unset locally    | Vercel Blob store for photos. Unset → `.data/uploads`                              |

**Signing in locally**: run `npm run dev`, enter any email on `/sign-in`, and open the link the dev server prints to its terminal.

## Database

Schema lives in `db/schema/`, migrations in `db/migrations/` (SQL, generated, committed).

- **Locally, with no `DATABASE_URL`**: the app opens a PGlite database in `.data/pglite` (gitignored, one per checkout) and brings it up to the latest migration on first use. Delete the folder to start over.
- **Against Neon**: set `DATABASE_URL` to a Neon branch's connection string (make a dev branch; never point local dev at production).
- **Changing the schema**: edit `db/schema/`, run `npm run db:generate`, review and commit the SQL it writes.
- **Applying migrations**: `npm run db:migrate` migrates whatever `DATABASE_URL` points at (or the local PGlite). Deployed databases are migrated by the operator, by hand, before the deploy that needs them; the build never migrates.

## Scripts

| Script                | What it does                                                      |
| --------------------- | ----------------------------------------------------------------- |
| `npm run dev`         | Dev server on this checkout's port (`scripts/dev-port.mjs`)       |
| `npm run build`       | Production build                                                  |
| `npm run verify`      | lint, format check, typecheck, tests with coverage, build         |
| `npm run lint`        | ESLint                                                            |
| `npm run format`      | Prettier (write); `format:check` only checks                      |
| `npm test`            | Vitest once; `test:watch` watches, `test:cov` adds coverage       |
| `npm run test:e2e`    | Playwright against a production build on this checkout's E2E port |
| `npm run db:generate` | Write a SQL migration from changes in `db/schema/`                |
| `npm run db:migrate`  | Apply pending migrations to `DATABASE_URL` (or the local PGlite)  |

## Development workflow

See [AGENTS.md](AGENTS.md): Linear issues, one worktree and PR per issue into `staging`, squash merges, `main` fast-forwarded on release.
