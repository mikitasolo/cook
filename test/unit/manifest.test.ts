import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import manifest from '@/app/manifest';

describe('web app manifest', () => {
  let m: Awaited<ReturnType<typeof manifest>>;
  beforeAll(async () => {
    m = await manifest();
  });

  it('is an installable standalone app named Cook', () => {
    expect(m.name).toBe('Cook');
    expect(m.display).toBe('standalone');
    expect(m.start_url).toBe('/');
  });

  it('has 192 and 512 icons plus a maskable one, all present on disk', () => {
    const icons = m.icons ?? [];
    expect(icons.some((i) => i.sizes === '192x192' && i.purpose === 'any')).toBe(true);
    expect(icons.some((i) => i.sizes === '512x512' && i.purpose === 'any')).toBe(true);
    expect(icons.some((i) => i.purpose === 'maskable')).toBe(true);
    for (const i of icons) expect(existsSync(join(process.cwd(), 'public', i.src))).toBe(true);
  });

  it('uses the light theme tokens for its colours', () => {
    expect(m.background_color).toBe('#f7f2ea');
    expect(m.theme_color).toBe('#f7f2ea');
  });
});
