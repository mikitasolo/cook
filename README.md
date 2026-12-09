# Cook

A private cookbook for your family: save recipes with their ingredients, steps and photos, share a cookbook with the people you cook for, and keep a log of every time a dish is made and how it turned out.

## Features

Being built. The plan lives in Linear, project **Cook v1** (team Cook).

## Tech stack

- **Next.js 16** (App Router) and **React 19**, **TypeScript** (strict)
- **Tailwind CSS v4**
- **Vitest** + React Testing Library for unit, component and API tests; **Playwright** (+ axe) for end-to-end
- Coming with their tickets: **Postgres** on Neon with **Drizzle** (COOK-2), **Auth.js** magic-link sign-in (COOK-3), **Vercel Blob** for photos (COOK-7), hosted on **Vercel** (COOK-11)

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

None yet. `.env.example` lists them as they're added; copy it to `.env.local`.

## Scripts

| Script             | What it does                                                      |
| ------------------ | ----------------------------------------------------------------- |
| `npm run dev`      | Dev server on this checkout's port (`scripts/dev-port.mjs`)       |
| `npm run build`    | Production build                                                  |
| `npm run verify`   | lint, format check, typecheck, tests with coverage, build         |
| `npm run lint`     | ESLint                                                            |
| `npm run format`   | Prettier (write); `format:check` only checks                      |
| `npm test`         | Vitest once; `test:watch` watches, `test:cov` adds coverage       |
| `npm run test:e2e` | Playwright against a production build on this checkout's E2E port |

## Development workflow

See [AGENTS.md](AGENTS.md): Linear issues, one worktree and PR per issue into `staging`, squash merges, `main` fast-forwarded on release.
