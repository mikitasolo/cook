import { describe, expect, it } from 'vitest';
import { safeNextPath } from '@/lib/safeRedirect';

describe('safeNextPath', () => {
  it.each([
    ['/', '/'],
    ['/cookbooks/abc', '/cookbooks/abc'],
    ['/recipes/1?tab=log#history', '/recipes/1?tab=log#history'],
  ])('keeps the local path %s', (input, expected) => {
    expect(safeNextPath(input)).toBe(expected);
  });

  it.each([
    'https://evil.example',
    '//evil.example',
    '/\\evil.example',
    '/\t/evil.example',
    'javascript:alert(1)',
    'cookbooks',
    '',
    undefined,
    ['/a'],
    `/${'a'.repeat(3000)}`,
  ])('refuses %j and falls back', (input) => {
    expect(safeNextPath(input, '/home')).toBe('/home');
  });
});
