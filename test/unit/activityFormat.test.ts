import { describe, expect, it } from 'vitest';
import { actorLabel, dayOf } from '@/lib/activity/format';

describe('actorLabel', () => {
  it('says "You" for the viewer, the display name for others, "Someone" without one', () => {
    expect(actorLabel({ actorName: 'Olga', mine: true })).toBe('You');
    expect(actorLabel({ actorName: 'Olga', mine: false })).toBe('Olga');
    expect(actorLabel({ actorName: null, mine: false })).toBe('Someone');
    expect(actorLabel({ actorName: '  ', mine: false })).toBe('Someone');
  });
});

describe('dayOf', () => {
  it('is the UTC calendar day of a moment', () => {
    expect(dayOf(new Date('2026-12-09T23:30:00Z'))).toBe('2026-12-09');
    expect(dayOf(new Date('2026-12-10T00:30:00+03:00'))).toBe('2026-12-09');
  });
});
