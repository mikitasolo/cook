#!/usr/bin/env node
// Post-deploy smoke check against a running deployment. Read-only: it signs
// nobody in and writes nothing.
//
//   npm run smoke -- https://cook.mikitasolo.co
//   npm run smoke -- https://cook-git-staging-….vercel.app
//
// Checks: the health endpoint reaches the database, the sign-in page renders,
// a signed-out visit to the app lands on sign-in, and security headers are set.
// Exits non-zero if any check fails.
//
// Staging sits behind Vercel's deployment protection; set
// VERCEL_AUTOMATION_BYPASS_SECRET (Project → Settings → Deployment Protection →
// Protection Bypass for Automation) to check it from outside.
const base = (process.argv[2] || process.env.SMOKE_URL || '').replace(/\/+$/, '');
if (!/^https?:\/\//.test(base)) {
  console.error('Usage: npm run smoke -- <deployment URL>');
  process.exit(2);
}

const failures = [];
async function check(name, fn) {
  try {
    await fn();
    console.log(`ok    ${name}`);
  } catch (error) {
    failures.push(name);
    console.log(`FAIL  ${name}: ${error instanceof Error ? error.message : error}`);
  }
}
function expect(condition, message) {
  if (!condition) throw new Error(message);
}
const bypass = process.env.VERCEL_AUTOMATION_BYPASS_SECRET?.trim();
const get = (path) =>
  fetch(`${base}${path}`, {
    redirect: 'manual',
    signal: AbortSignal.timeout(15_000),
    headers: bypass ? { 'x-vercel-protection-bypass': bypass } : {},
  });

await check('health: app and database respond', async () => {
  const res = await get('/api/health');
  const body = await res.json().catch(() => null);
  expect(
    res.status === 200 && body?.ok === true,
    `status ${res.status}, body ${JSON.stringify(body)}`
  );
});

await check('sign-in page renders with its email form', async () => {
  const res = await get('/sign-in');
  const html = await res.text();
  expect(res.status === 200, `status ${res.status}`);
  expect(html.includes('type="email"'), 'no email field in the page');
});

await check('signed-out visit to the app goes to sign-in', async () => {
  const res = await get('/');
  const location = res.headers.get('location') ?? '';
  expect(res.status >= 300 && res.status < 400, `status ${res.status}, expected a redirect`);
  expect(location.includes('/sign-in'), `redirects to ${location || 'nowhere'}`);
});

await check('security headers are set', async () => {
  const res = await get('/sign-in');
  for (const header of ['content-security-policy', 'x-content-type-options', 'referrer-policy']) {
    expect(res.headers.get(header), `missing ${header}`);
  }
  expect(!res.headers.get('x-powered-by'), 'x-powered-by is exposed');
});

if (failures.length) {
  console.error(`\n${failures.length} check(s) failed on ${base}.`);
  process.exit(1);
}
console.log(`\nAll checks passed on ${base}.`);
