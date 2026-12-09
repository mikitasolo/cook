import { describe, expect, it } from 'vitest';
import { displayNameSchema } from '@/lib/displayName';

describe('displayNameSchema', () => {
  it('trims and collapses whitespace', () => {
    expect(displayNameSchema.parse('  Grandma   Olga ')).toBe('Grandma Olga');
  });

  it.each(['', '   ', 'a'.repeat(41), 'Ann\u0007'])('refuses %j', (value) => {
    expect(displayNameSchema.safeParse(value).success).toBe(false);
  });

  it('accepts names in any script', () => {
    expect(displayNameSchema.parse('Бабушка Оля')).toBe('Бабушка Оля');
  });
});
