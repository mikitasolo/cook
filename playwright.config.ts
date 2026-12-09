import { defineConfig, devices } from '@playwright/test';
import { workspacePorts } from './scripts/dev-port.mjs';

// One port per checkout (scripts/dev-port.mjs): 3600 in the main checkout,
// one above the workspace's dev port in a worktree, so parallel workspaces
// never collide. `E2E_PORT` overrides it.
const E2E_PORT = workspacePorts(process.env, __dirname).e2e;
const BASE_URL = `http://localhost:${E2E_PORT}`;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list']],
  timeout: 30_000,
  expect: { timeout: 10_000 },
  // E2E runs the production build, the closest thing to what ships.
  // A fresh local database and email outbox per run (.data/e2e, gitignored):
  // the console transport writes each email there so a spec can follow a
  // magic link (lib/env.ts emailOutboxDir, never on a deployment).
  webServer: {
    command: `rm -rf .data/e2e && npm run build && npx next start --port ${E2E_PORT}`,
    env: {
      PGLITE_DIR: '.data/e2e/pglite',
      EMAIL_TRANSPORT: 'console',
      EMAIL_OUTBOX_DIR: '.data/e2e/outbox',
      LOCAL_UPLOADS_DIR: '.data/e2e/uploads',
    },
    url: BASE_URL,
    timeout: 240_000,
    reuseExistingServer: false,
  },
  use: {
    baseURL: BASE_URL,
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'public',
      testMatch: /.*\.public\.spec\.ts/,
      use: { ...devices['Desktop Chrome'], storageState: { cookies: [], origins: [] } },
    },
  ],
});
