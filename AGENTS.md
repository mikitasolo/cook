# AGENTS.md

Working instructions for AI agents (and humans) contributing to this repo. This file is the core and stays short: the full rules live in the topic files under [`docs/agents/`](docs/agents/), indexed under [Rules by topic](#rules-by-topic). **Before you change code in an area, read its topic file**: the one-line summaries here aren't the whole rule.

## Project

Cook, a private family cookbook: **Next.js 16 (App Router), React 19, TypeScript (`strict`, keep it green), Tailwind v4**. Package manager is **npm**, Node 24. Path alias `@/*` maps to the repo root. **Postgres with Drizzle ORM** (Neon when deployed, PGlite locally and in tests). **Auth.js v5** magic-link sign-in with database sessions. **Vercel Blob** for photos, re-encoded with **sharp**.

## Commands

```bash
npm ci               # install deps (scripts/workspace-setup.sh runs this for you)
npm run dev          # local dev server, on this checkout's own port (scripts/dev-port.mjs: 3500 in the main checkout)
npm run verify       # every must-pass check below, in order, stopping at the first failure; `-- --quick` is the pre-push subset
npm run lint         # eslint — must pass before done
npm run format:check # prettier --check — must pass before done (npm run format fixes it)
npx tsc --noEmit     # typecheck — must pass before done
npm run test:cov     # full Vitest suite + the coverage floor in vitest.config.mts — must pass before done
npm run build        # production build — must pass before done
npm run test:e2e     # Playwright end-to-end suite against a production build
npm run db:generate  # write a SQL migration from db/schema changes (commit it)
npm run db:migrate   # apply migrations to DATABASE_URL, or the local PGlite when unset
npm run test:watch   # watch mode
npm test             # the Vitest suite without coverage
```

## How work flows

Tasks live in **Linear** (workspace `mikitasolo`, team **Cook**, keys `COOK-<n>`, project **Cook v1** with milestones **Core** and **Additional**). Each issue is worked in its own **git worktree** + branch cut from `origin/staging`, under `~/orca/workspaces/cook/`, usually by an AI agent. The human **operator** sets priorities, answers product questions and releases.

### Branches

- **`staging`** is the default and integration branch. Every change reaches it through a **PR**, **squash-merged** (the PR title becomes the commit subject, the body its message). **CI** runs on every PR and on pushes to `staging` and `main`: `ci.yml` (lint, format, typecheck, tests with coverage, build, `check:trace`) and `e2e.yml` (Playwright). `audit.yml` runs daily on `staging`, on demand, and on a PR that changes `package.json` / `package-lock.json`; it fails on a high or critical runtime advisory. Vercel builds only `staging` and `main`, so a change's first real Vercel build is its `staging` deploy: smoke `staging` after a merge that touches the build, env or runtime.
- **`main` is production** (Vercel deploys on push). It only ever **fast-forwards to `staging`** (`npm run release`, operator only): never commit to it or open a PR into it.
- **Every release is tagged.** `npm run release` pins `origin/staging`'s commit, tags it `release-YYYY-MM-DD` (UTC; `.2`, `.3`… for later releases that day, annotated with the commits it ships) and pushes `main` and the tag in one `git push --atomic`. `npm run release:preview` shows what would ship. **To roll back**, promote the previous `release-*` tag's deployment with Vercel's Instant Rollback, then fix forward on `staging` (`main` never moves backwards).
- **A push to `main` is a release.** `release-notify.yml` posts the changelog (the commit subjects it ships) to Telegram and moves the Linear issues those commits close (`Closes COOK-<n>`) from **On Staging** to **Done**. Secrets `TELEGRAM_BOT_TOKEN` / `TELEGRAM_CHAT_ID` / `LINEAR_API_KEY`; without them each job prints a preview and changes nothing.

### Issue statuses

| Status      | Meaning                                         | Moved by                                    |
| ----------- | ----------------------------------------------- | ------------------------------------------- |
| Backlog     | Idea, or not specified well enough to build yet | operator / lead agent                       |
| Todo        | Spec is ready — an agent can take it            | operator / lead agent                       |
| In Progress | Being worked in a workspace                     | the agent, when it starts                   |
| In Review   | PR is open                                      | the agent (or GitHub integration)           |
| On Staging  | Squash-merged into `staging`, not yet released  | whoever merges                              |
| Done        | Released to production                          | `release-notify.yml`, on the push to `main` |
| Canceled    | Won't do                                        | operator                                    |

Labels: one **Type** (Feature / Bug / Improvement / Tech debt — maps to the commit prefix) and one **Area** (Infra & CI, Auth & accounts, Recipes, Cookbooks & sharing, Cooking log, Design system) per issue. The project description holds the product decisions and domain notes: read it before starting an issue.

### Agent lifecycle for an issue

1. **Read the issue** through the Linear MCP server: description, comments, and the project description. If the acceptance criteria are missing or ambiguous, especially near the domain invariants, **ask before writing code**. Don't guess at product decisions.
2. **Move the issue to In Progress.**
3. **Stay in your workspace branch.** Never check out, commit to, or push `staging` or `main`.
4. **Implement with tests** (see Testing policy), after reading the topic files for the areas you touch. Stay in scope: an unrelated bug or idea becomes a **new Linear issue in Backlog** (linked from the PR).
5. **Verify**: `npm run verify`, plus `npm run test:e2e` if you touched a flow the E2E tests cover.
6. **Review your own diff** (`git diff origin/staging...`) as a skeptical reviewer: correctness, the domain invariants, missing tests, leftover debug code, docs the change makes stale. Fix what you find.
7. **Commit, push your branch, open a PR into `staging`** (`gh pr create --base staging`), following the rules below.
8. **Get CI green** on the PR and report in the body anything CI doesn't run (manual checks, E2E you ran locally).
9. **Hand off**: the PR link, what changed, how you verified it, and anything the operator must do by hand (env vars, migrations, dashboard config).

**Operator-only**: releasing to `main`, running a migration against a deployed database, changing env vars or secrets in Vercel/Neon/GitHub. A PR that needs one of these says so under "Manual steps" and isn't merged until the operator has seen it.

### Pull requests & commit messages

- **Conventional-commit prefix** in the PR title: `feat:` `fix:` `perf:` `refactor:` `docs:` `test:` `build:` `ci:` `chore:`.
- **PR titles are published**: every subject in a release goes verbatim into the Telegram changelog.
- **Imperative, specific subject** that stands alone: `feat: log a cook with a rating and notes`, not `feat: cook log` or `fix: review comments`.
- **No issue ID in the title.** Put `Closes COOK-<n>` in the **body** (the release moves exactly those issues to Done), or `Part of COOK-<n>` for a PR that doesn't finish the issue.
- **The body becomes the squash commit's message**: explain _why_, plus what a future reader would otherwise reconstruct. Follow `.github/pull_request_template.md`.
- **One issue, one PR, one coherent change.**

### Parallel workspaces

- **Ports**: each worktree gets its own dev / E2E pair from its path (`scripts/dev-port.mjs`, 4000–4799; the main checkout keeps 3500 / 3600, clear of Wishlist's 3000–3999). Never hard-code a port.
- **Conflicts**: other PRs touch `README.md` / `AGENTS.md` / `docs/agents/` too. Rebase onto `origin/staging` and force-push **your own branch** with `--force-with-lease`; don't merge `staging` into it.
- **A real install in every worktree** (`npm ci`, which setup runs): `next build` and E2E need it.
- **Never print, commit, or expose secrets** (`.env*`), and never use a deployed environment's credentials locally.

## Testing policy (required)

**Add or update tests for every change that touches logic — no exceptions for "small" fixes.** Access control (who can open, edit or delete a cookbook, recipe or log entry) must always be covered.

- **New pure logic** (`lib/**`, validation schemas) → a unit test.
- **New/changed interactive component behaviour** (conditional rendering, state, optimistic updates) → a component test. Skip purely presentational markup.
- **New/changed API route or server action with authorization or business rules** → an API test against an in-memory database, one case per role.
- **Every bug you fix** → a regression test tagged with a `// regression:` comment citing the cause.

### Test layout & harness

- `test/unit/**` — pure functions and schemas (node env, no DB).
- `test/components/**` — React Testing Library; **`// @vitest-environment jsdom`** as the first line.
- `test/api/**` — route handlers and server actions against a real database (`test/api/seed.ts`: `seedFamily()` makes a cookbook with an owner, editor, viewer and a stranger): an in-memory PGlite per file, migrated, emptied before each test (`test/db.ts`). Start the file with `vi.mock('@/db/client', async () => (await import('../db')).mockDbClient());` and call `setupTestDb()`; read and seed through `testDb()`. `server-only` is stubbed for Vitest.
- `e2e/**` — Playwright, against a production build (`webServer` in `playwright.config.ts`) with a fresh PGlite database per run in `.data/e2e`; the console email transport also writes each email to `.data/e2e/outbox`, and `e2e/outbox.ts` reads the last sign-in link, so a spec signs in through the real magic-link flow. Specs are `*.public.spec.ts` (signed out) or `*.authed.spec.ts`. Every spec imports `test` / `expect` from `e2e/fixtures.ts`, never `@playwright/test` (ESLint enforces): that `test` fails a spec on any uncaught page error or unallowed `console.error`. Keep E2E to a few resilient smoke tests per flow.

## Rules by topic

### [Domain invariants](docs/agents/invariants.md) — correctness and privacy rules; never regress them

- **Access** to a cookbook and everything in it is decided only by `lib/access.ts` (`getCookbookAccess`, `can`, `authorizeCookbook`, `canReadCookbookSql` in queries): owner / editor / viewer / none, four actions. One owner by construction (`cookbooks.owner_id`); members are editors or viewers. Can't open it → the same 404 / message as missing. Every server action authorizes itself and has a test per role. Child tables cascade on cookbook delete.
- **Sharing**: invite links are owner-made, viewer/editor only, 14 days, 10 live max; tokens are 192-bit, stored only as SHA-256, shown once, carried in the URL **fragment** (`/join#token`, never a path or query, never logged); every dead link looks the same; joining never changes an existing role; the owner can't leave or be demoted. The cookbook's recent activity is derived from existing rows, re-checked in its queries, names only. The home shelf's unread dot compares others' events with your `cookbook_visits` time, also re-checked in SQL; opening the cookbook or a recipe's page clears it, a background fetch or prefetch never does.
- **Never expose a user's email** to anyone else; people are named by display name. The session is `sessionPayload`'s allowlist (id, name, image), never the email.

### [Auth & email](docs/agents/auth.md)

- **Sign-in links** are sent only by the sign-in action (Auth.js's own POST is refused): Turnstile token, then rate limits per IP and address, then the email.
- **Pages** call `requireUser(path)` (`lib/session.ts`): signed out → `/sign-in?next=`, no display name → `/welcome`; server actions re-check with `getCurrentUser()` and authorize themselves. Every `next` goes through `safeNextPath`.
- **Your account** (`/account`, `lib/account.ts`): export your own data as JSON (rate-limited; never anyone else's email); deleting it takes the cookbooks you own and their files, keeps what you added elsewhere as by “Someone”, and ends every session.
- **Email** leaves only through `sendEmail` (`lib/email/send.ts`): `console` locally (prints, sends nothing; refused on deployments), `smtp` deployed; a recipient or link is never logged on the smtp path; every user value in a template is escaped.
- **Weekly email** (`lib/digest/`): opt-in per person (off by default), sent by a Sunday cron only for activity by others in cookbooks the recipient can open (`canReadCookbookSql`), claimed by compare-and-set so it can't double-send; unsubscribe by an HMAC token in the `/unsubscribe#` fragment, no sign-in.

### [Recipes](docs/agents/recipes.md)

- **One recipe, one cookbook**, opened only through `getRecipeForUser` (null for missing or not shared). Ingredients and steps are ordered JSON line arrays saved whole; **quantities stay text as typed**; everything passes `recipeInputSchema`. Pasted text is parsed by `parseIngredients.ts` and a guess never loses text.
- **Import from a web page** (`lib/recipeImport/`) only fills the new-recipe form, never saves; the server fetches the page through the SSRF guard (https, default port, public addresses checked at connect time and on every redirect, time and size caps, HTML only); recipe data comes from schema.org JSON-LD only; its photo comes through the same guard (photo types only) and the upload pipeline as the importer's unattached upload, never hotlinked, and a failed photo never fails the import; logs carry the host, never the URL.
- **Tags and search**: tags are normalised `text[]` (10 max); search matches every word against the recipe's normalised `search_text` (written on every save via `buildSearchText`), only in cookbooks the searcher can open, decided in the same query. A new searchable field goes into `buildSearchText` (and a backfill).
- **Shopping list**: one per person, saved whole to `shopping_lists` (cascades with the account, in the data download), read and written only by its owner through actions that take no user id; saves are versioned so a stale one is refused, not lost; a pre-sync `localStorage` list is merged in once. Lines merge only for the same name, note and unit with numeric amounts, else stay separate.
- **Cook log**: anyone who can open the cookbook logs a cook (calendar date, optional 1–5 rating, notes); you edit your own, the owner may delete any (`canChangeLog`). Stats (times cooked, last day, average of rated entries) are derived by `cookStats`, never stored.
- **Scaling and unit conversion** are display-only (`lib/recipes/scale.ts`): stored quantities and units stay as typed, a quantity that isn't understood shows unchanged, unknown units are scaled but never converted.
- **Copying** a recipe (`copyRecipeAction`) needs `read` on the source (checked first; unreadable = missing) and `editRecipes` on another cookbook, re-checked after the write; the copy is a new recipe by the copier with its search text rebuilt; its photos come as new files of the copier's (quota and `upload` limit apply; a failed copy frees them), the cook log stays.
- **Favorites / want to cook** (`recipe_marks`): private to the person who marks; only on recipes they can open, re-checked with `canReadCookbookSql` in the same query on every read and in the insert, so losing access hides them.
- **Meal plan** (`meal_plan_entries`): private to the planner or shared with the recipe's cookbook (`cookbook_id`), calendar days; same `canReadCookbookSql` re-check as marks; you remove what you added, the owner removes any shared entry; "Cooked it" makes one cook log entry per entry, for whoever taps it, under the entry's row lock.
- **Cards** are the accessible-card pattern: only the title is the link, stretched over the card; meta sits outside it.

### [Backend & platform](docs/agents/backend.md)

- **Rate limits** go through `rateLimit` (`lib/rateLimit.ts`, Upstash; off when unset): sign-in fails closed, the rest open; keys hashed, never logged.
- **Error monitoring**: Sentry, errors only (no tracing or replay), on only with a DSN on a Vercel deployment; every event and breadcrumb passes `lib/sentry/scrub.ts` (no emails, cookies, headers, bodies, queries or URL fragments; user id only); the browser reports through `/sentry-tunnel`.
- **Security headers** (CSP and friends) live in `next.config.ts`; a new third-party origin is added there deliberately, with a comment.
- **Offline recipes**: a hand-written service worker (`public/sw.js`, rules tested in `test/unit/offlineSw.test.ts`) keeps only the recipe pages a signed-in person opened; wiped on sign-out, on `/sign-in`, and when someone else signs in. Details: backend.md.
- **Photos**: uploads are sniffed by bytes (JPEG/PNG/WebP/AVIF only), decoded with every other libvips loader blocked, re-encoded to WebP without metadata; attached to recipes and cook log entries (3 max) **by photo id** in the save's transaction (only your own unattached uploads, on neither, or ones already on that recipe / entry); files freed after commit and on entry/recipe/cookbook delete, collected under row locks; uploads never saved are swept daily by a `CRON_SECRET`-guarded cron, rows first in one conditional delete; Vercel Blob when deployed, `.data/uploads` locally (never the real store). Details: backend.md.
- **Dependencies**: a PR that changes them runs `npm audit --omit=dev --audit-level=high` by hand; `overrides` are listed with their reason in backend.md.
- **Database**: every query goes through `getDb()` (`db/client.ts`); schema changes are a generated, committed migration; deployed databases are migrated by the operator before the deploy, never by the build.
- **Dates** a person picks (cooked on) are calendar dates (`YYYY-MM-DD`), never timestamps.

### [UI & design](docs/agents/ui.md)

- **A cookbook, not a dashboard**: colour only through tokens (`bg-surface`, `text-muted`, `text-accent`…), never raw palette classes; both themes AA-checked by `test/unit/contrast.test.ts`; Literata for titles, Onest for UI (both Cyrillic); the type scale only.
- **Shared kit only** (`components/ui/`: `Button`, `IconButton`, `Field` + `Input`/`Textarea`/`Select`, `Dialog` on native `<dialog>`, `Menu`, `EmptyState`, `Skeleton`, `Toast`, `Icon` from Lucide in four sizes); see it all on `/dev/ui` (local only).
- **Languages**: English and Russian, from `lib/i18n/` (catalogs in `messages/`, cookie `cook-locale`, `getT()` on the server, `useT()` on the client); copy on a translated screen goes into both catalogs. See ui.md.
- **Avatar initials** are drawn by CSS (`content: attr(data-initials)`), so the account button's name stays "Account" (axe label-in-name).
- **Layout**: signed-in pages under `app/(app)/` (header + account menu), sign-in/welcome under `app/(auth)/`; mobile-first; sentence case, "…" only on pending labels; visible focus everywhere; new screens get an axe scan in `e2e/a11y.public.spec.ts`.

## Keep docs current

When a change affects how the project is set up, run, or structured, update the docs in the **same** change — stale docs are worse than none:

- New/changed/removed **env var** → `README.md` and `.env.example`.
- New/removed **npm script**, dependency, or tech-stack change → `README.md`.
- New or removed user-facing **feature** → the README feature list.
- New or changed **convention, invariant, or workflow** → the topic file in `docs/agents/` it belongs to, plus its one-line entry under Rules by topic here. **Keep this file lean**: detail goes in the topic files.
- **Deferred ideas and follow-ups** go to Linear (Backlog), not into a file in the repo.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
