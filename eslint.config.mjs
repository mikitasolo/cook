import next from 'eslint-config-next';

// eslint-config-next v16 ships a native flat config (core-web-vitals + typescript).
const eslintConfig = [
  {
    ignores: [
      '.next/**',
      'node_modules/**',
      'coverage/**',
      'test-results/**',
      'playwright-report/**',
      '.context/**',
      '.data/**',
      'next-env.d.ts',
    ],
  },
  ...next,
  {
    // Test files use plain <img> stubs on purpose (next/image is mocked).
    files: ['test/**'],
    rules: { '@next/next/no-img-element': 'off' },
  },
  {
    // E2E specs take `test` and `expect` from e2e/fixtures.ts, whose `test`
    // fails a spec on an uncaught page error or an unexpected console.error.
    // Types can still come from @playwright/test.
    files: ['e2e/**/*.ts'],
    ignores: ['e2e/fixtures.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: '@playwright/test',
              importNames: ['test', 'expect'],
              message:
                "Import test and expect from './fixtures', which fails a spec on console errors.",
            },
          ],
        },
      ],
    },
  },
];

export default eslintConfig;
