import { describe, expect, it } from 'vitest';
import { isPersonReading } from '@/lib/activity/reading';
import { BACKGROUND_SAVE_HEADER } from '@/lib/offline/constants';

describe('isPersonReading', () => {
  it('is true for a plain page request', () => {
    expect(isPersonReading(new Headers({ accept: 'text/html' }))).toBe(true);
    expect(isPersonReading(new Headers({ rsc: '1' }))).toBe(true);
    expect(isPersonReading(new Headers())).toBe(true);
  });

  // regression: COOK-48. The offline worker re-fetches a recipe page to keep
  // it; that fetch is not the person reading, so it must not clear the dot.
  it("is false for the offline worker's background copy", () => {
    expect(isPersonReading(new Headers({ [BACKGROUND_SAVE_HEADER]: '1' }))).toBe(false);
  });

  it('is false for a browser prefetch', () => {
    expect(isPersonReading(new Headers({ 'sec-purpose': 'prefetch' }))).toBe(false);
    expect(isPersonReading(new Headers({ 'sec-purpose': 'prefetch;prerender' }))).toBe(false);
    expect(isPersonReading(new Headers({ purpose: 'Prefetch' }))).toBe(false);
  });
});
