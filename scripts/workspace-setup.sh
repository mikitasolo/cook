#!/usr/bin/env bash
# Prepares a fresh agent workspace (a git worktree cut from staging). Run it
# from the worktree root.
#
# - Copy the main checkout's `.env.local` if this worktree has none (local
#   secrets only: never a deployed environment's).
# - Install dependencies and the Chromium build this Playwright version
#   expects (a no-op when the shared cache already has it).
# - Turn on the tracked git hooks (.githooks/pre-push runs the quick checks).
# - Warn if this worktree's dev port clashes with another's.
set -euo pipefail

ROOT="$(git worktree list --porcelain | head -1 | cut -d' ' -f2-)"
if [ ! -f .env.local ] && [ -f "$ROOT/.env.local" ]; then
  cp "$ROOT/.env.local" .env.local
fi

npm ci
npx playwright install chromium

# The path is relative, so this one shared setting works in every worktree.
git config core.hooksPath .githooks

node scripts/dev-port.mjs --check || true
