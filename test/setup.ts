import '@testing-library/jest-dom/vitest';
import { vi } from 'vitest';

// Server code reads the request's language through next/headers, which doesn't
// exist under Vitest: every test sees English (a file can mock this itself).
vi.mock('@/lib/i18n/server', async () => {
  const { translator } = await import('@/lib/i18n/translate');
  return { getT: async () => translator('en'), getLocale: async () => 'en' };
});
