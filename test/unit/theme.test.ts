import { describe, expect, it } from 'vitest';
import { parseThemeChoice, resolveTheme } from '@/lib/theme';
import { initials } from '@/lib/initials';

describe('theme', () => {
  it('treats anything but light or dark as System', () => {
    expect(parseThemeChoice('dark')).toBe('dark');
    expect(parseThemeChoice('light')).toBe('light');
    expect(parseThemeChoice(null)).toBe('system');
    expect(parseThemeChoice('sepia')).toBe('system');
  });

  it('resolves System from the OS preference, and a choice over it', () => {
    expect(resolveTheme('system', true)).toBe('dark');
    expect(resolveTheme('system', false)).toBe('light');
    expect(resolveTheme('light', true)).toBe('light');
  });
});

describe('initials', () => {
  it.each([
    ['Olga Petrova', 'OP'],
    ['olga', 'O'],
    ['  Grandma  Olga  Ivanovna ', 'GI'],
    ['Бабушка Оля', 'БО'],
    ['', '?'],
  ])('%j → %s', (name, expected) => {
    expect(initials(name)).toBe(expected);
  });
});
