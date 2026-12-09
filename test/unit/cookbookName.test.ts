import { describe, expect, it } from 'vitest';
import { confirmsName, cookbookNameSchema } from '@/lib/cookbookName';
import { coverClass, COVER_CLASSES } from '@/lib/coverHue';
import { roleLabel } from '@/lib/roleLabel';

describe('cookbookNameSchema', () => {
  it('trims and collapses whitespace, and refuses blank or overlong names', () => {
    expect(cookbookNameSchema.parse('  Family   favourites ')).toBe('Family favourites');
    expect(cookbookNameSchema.safeParse(' ').success).toBe(false);
    expect(cookbookNameSchema.safeParse('a'.repeat(61)).success).toBe(false);
    expect(cookbookNameSchema.safeParse('Bad\u0000name').success).toBe(false);
  });
});

describe('confirmsName', () => {
  it('ignores case and surrounding spaces, nothing else', () => {
    expect(confirmsName(' my  COOKBOOK ', 'My cookbook')).toBe(true);
    expect(confirmsName('My cookboo', 'My cookbook')).toBe(false);
    expect(confirmsName('', 'My cookbook')).toBe(false);
  });
});

describe('coverClass', () => {
  it('is stable per id and uses every colour', () => {
    expect(coverClass('abc')).toBe(coverClass('abc'));
    const seen = new Set(Array.from({ length: 200 }, (_, i) => coverClass(`cookbook-${i}`)));
    expect(seen.size).toBe(COVER_CLASSES.length);
  });
});

describe('roleLabel', () => {
  it('says what a role lets you do', () => {
    expect(roleLabel('editor')).toBe('Can edit');
    expect(roleLabel('viewer')).toBe('Can view');
    expect(roleLabel('owner')).toBe('Owner');
  });
});
