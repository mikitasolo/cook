import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./', import.meta.url)),
      'server-only': fileURLToPath(new URL('./test/stubs/server-only.ts', import.meta.url)),
    },
  },
  test: {
    globals: true,
    // Vitest owns test/**; Playwright specs live in e2e/** (see playwright.config.ts).
    include: ['test/**/*.test.{ts,tsx}'],
    // Default to node; component tests opt into jsdom with a
    // `// @vitest-environment jsdom` docblock at the top of the file.
    environment: 'node',
    setupFiles: ['./test/setup.ts'],
    coverage: {
      provider: 'v8',
      reporter: ['text-summary', 'html'],
      // The surface the harness exercises directly: API route handlers,
      // components and pure lib logic. Pages (app/**/page.tsx) are covered by
      // Playwright instead.
      include: ['app/api/**/*.ts', 'components/**/*.tsx', 'lib/**/*.ts', 'db/**/*.ts'],
      // db/local.ts only opens the on-disk dev database; tests use test/db.ts.
      exclude: [
        '**/*.d.ts',
        'test/**',
        'db/local.ts',
        'db/migrations/**',
        // Table declarations, no logic (their FK callbacks run only in drizzle-kit).
        'db/schema/**',
        // Auth.js configuration with no logic of its own; the sign-in E2E runs it.
        'lib/auth.ts',
        'app/api/auth/**',
      ],
      // A non-regression ratchet, set just under real coverage once there is
      // code to cover (2026-12-09, COOK-3: lines 92.7, statements 91.7, functions 100,
      // branches 86; the Neon branch of db/client.ts runs only when deployed). Raise it as coverage grows; never lower it to make a
      // change pass.
      thresholds: { lines: 90, statements: 89, functions: 98, branches: 84 },
    },
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
