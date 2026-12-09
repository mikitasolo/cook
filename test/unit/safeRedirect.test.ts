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

describe('safeNextPath with our own origin', () => {
  const origin = 'https://cook.example';

  // regression: Auth.js sends a new account to /welcome?callbackUrl=<absolute
  // URL>; refusing every absolute URL sent people who signed up through an
  // invite link home instead of back to /join.
  it('turns an absolute URL on our origin into its path', () => {
    expect(safeNextPath('https://cook.example/join', '/', origin)).toBe('/join');
    expect(safeNextPath('https://cook.example/recipes/1?x=1#log', '/', origin)).toBe(
      '/recipes/1?x=1#log'
    );
  });

  it.each([
    'https://evil.example/join',
    'http://cook.example/join', // a different scheme is a different origin
    'https://cook.example.evil.example/join',
    'https://cook.example@evil.example/join',
    'javascript://cook.example/%0aalert(1)',
  ])('still refuses %s', (value) => {
    expect(safeNextPath(value, '/home', origin)).toBe('/home');
  });

  it('keeps refusing absolute URLs when no origin is given', () => {
    expect(safeNextPath('https://cook.example/join')).toBe('/');
  });
});
