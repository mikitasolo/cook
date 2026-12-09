#!/usr/bin/env node
// Releases staging to production: fast-forwards `main` to `origin/staging`
// and tags the commit `release-YYYY-MM-DD[-n]`. Vercel deploys `main`.
//
//   npm run release              show what would ship, ask, then release
//   npm run release -- --dry-run show what would ship and stop
//
// Operator-only (AGENTS.md). Never forces: if `main` has a commit `staging`
// doesn't, the push is refused and the release stops. Migrate the production
// database first when the release carries a migration (the script warns).
import { spawnSync } from 'node:child_process';
import { createInterface } from 'node:readline/promises';

const dryRun = process.argv.includes('--dry-run');

function git(...args) {
  const r = spawnSync('git', args, { encoding: 'utf8' });
  if (r.status !== 0) {
    console.error(`git ${args.join(' ')} failed:\n${r.stderr.trim()}`);
    process.exit(1);
  }
  return r.stdout.trim();
}
const ok = (...args) => spawnSync('git', args).status === 0;

git('fetch', '--quiet', '--tags', 'origin', 'staging', 'main');
const staging = git('rev-parse', 'origin/staging');
const main = git('rev-parse', 'origin/main');

if (staging === main) {
  console.log('Nothing to release: main is already at staging.');
  process.exit(0);
}
if (!ok('merge-base', '--is-ancestor', main, staging)) {
  console.error('main has commits staging lacks; a fast-forward is impossible. Stopping.');
  process.exit(1);
}

console.log(`Releasing ${staging.slice(0, 7)} to production. Changes since the last release:\n`);
console.log(git('log', '--oneline', '--no-decorate', `${main}..${staging}`));

const migrations = git('diff', '--name-only', main, staging, '--', 'db/migrations/*.sql');
if (migrations) {
  console.log(
    `\nThis release carries migrations. Apply them to the production database first:\n${migrations}`
  );
}

const today = new Date().toISOString().slice(0, 10);
const taken = new Set(git('tag', '--list', `release-${today}*`).split('\n').filter(Boolean));
let tag = `release-${today}`;
for (let n = 2; taken.has(tag); n++) tag = `release-${today}-${n}`;

if (dryRun) {
  console.log(`\nDry run: would fast-forward main to ${staging.slice(0, 7)} and tag ${tag}.`);
  process.exit(0);
}

const rl = createInterface({ input: process.stdin, output: process.stdout });
const answer = await rl.question(`\nFast-forward main and tag ${tag}? [y/N] `);
rl.close();
if (answer.trim().toLowerCase() !== 'y') {
  console.log('Not released.');
  process.exit(0);
}

// A plain push of a commit to `main` is refused unless it's a fast-forward.
git('push', 'origin', `${staging}:refs/heads/main`);
git('tag', '-a', tag, staging, '-m', `Release ${today}`);
git('push', 'origin', `refs/tags/${tag}`);
console.log(
  `\nReleased ${tag}. Vercel is deploying main; then run: npm run smoke -- https://cook.mikitasolo.co`
);
