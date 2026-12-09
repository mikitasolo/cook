import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./', import.meta.url)),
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
      exclude: ['**/*.d.ts', 'test/**'],
      // A non-regression ratchet, set just under real coverage once there is
      // code to cover. Raise it as coverage grows; never lower it to make a
      // change pass.
      thresholds: { lines: 0, statements: 0, functions: 0, branches: 0 },
    },
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
