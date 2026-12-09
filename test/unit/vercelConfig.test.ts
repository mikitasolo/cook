import { createRequire } from 'node:module';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const vercelConfig = require('../../vercel.json') as {
  git?: { deploymentEnabled?: boolean | Record<string, boolean> };
};

/**
 * Does a push to `branch` start a Vercel deployment? Mirrors Vercel's rules for
 * `git.deploymentEnabled`: keys are minimatch globs, a branch no key matches
 * deploys, and one several keys match deploys if any of them is `true`. Node's
 * `matchesGlob` is minimatch underneath, so `*` stops at a `/`.
 */
function deploys(branch: string): boolean {
  const setting = vercelConfig.git?.deploymentEnabled ?? true;
  if (typeof setting === 'boolean') return setting;
  const matched = Object.entries(setting).filter(([glob]) => path.posix.matchesGlob(branch, glob));
  return matched.length === 0 || matched.some(([, enabled]) => enabled);
}

describe('vercel.json', () => {
  it('deploys staging and production', () => {
    expect(deploys('staging')).toBe(true);
    expect(deploys('main')).toBe(true);
  });

  // Wishlist learned this the hard way (WIS-185): `"*": false` doesn't match
  // across a `/`, and every Linear branch has one, so each PR push deployed and
  // spent the Hobby plan's daily cap. The catch-all must be `"**"`.
  it.each([
    'nikitasolo1134/cook-11-first-deploy-vercel-neon-blob-email',
    'dependabot/npm_and_yarn/next-16.6.0',
    'cook-12-import',
    'staging-old',
    'release/main',
  ])('builds no preview for the PR branch %s', (branch) => {
    expect(deploys(branch)).toBe(false);
  });
});
