import { describe, expect, it } from 'vitest';
import {
  buildCookSteps,
  detectTimers,
  formatClock,
  moveStep,
  swipeDelta,
} from '@/lib/recipes/cookMode';

describe('buildCookSteps', () => {
  it('numbers real steps and attaches the section above them', () => {
    const steps = buildCookSteps([
      { id: 'a', kind: 'step', text: 'Chop' },
      { id: 'b', kind: 'section', title: 'Sauce' },
      { id: 'c', kind: 'step', text: 'Simmer' },
    ]);
    expect(steps).toEqual([
      { id: 'a', number: 1, text: 'Chop', section: null },
      { id: 'c', number: 2, text: 'Simmer', section: 'Sauce' },
    ]);
  });
});

describe('moveStep', () => {
  it('stays between the first step and the done screen', () => {
    expect(moveStep(0, -1, 3)).toBe(0);
    expect(moveStep(1, 1, 3)).toBe(2);
    expect(moveStep(3, 1, 3)).toBe(3);
  });
});

describe('swipeDelta', () => {
  it('goes forward on a left swipe and back on a right swipe', () => {
    expect(swipeDelta(-100, 5)).toBe(1);
    expect(swipeDelta(100, 5)).toBe(-1);
  });
  it('ignores short and mostly vertical drags (scrolling)', () => {
    expect(swipeDelta(-30, 0)).toBe(0);
    expect(swipeDelta(-80, 90)).toBe(0);
  });
});

describe('detectTimers', () => {
  it('finds durations in English and Russian', () => {
    expect(detectTimers('Simmer for 20 minutes, then rest 1 hour.')).toEqual([
      { label: '20 minutes', seconds: 1200 },
      { label: '1 hour', seconds: 3600 },
    ]);
    expect(detectTimers('Варить 15 минут')).toEqual([{ label: '15 минут', seconds: 900 }]);
  });
  it('takes the longer end of a range and handles halves and decimals', () => {
    expect(detectTimers('Bake 10-15 min')[0].seconds).toBe(900);
    expect(detectTimers('Chill 1½ hours')[0].seconds).toBe(5400);
    expect(detectTimers('Boil 1,5 min')[0].seconds).toBe(90);
  });
  it('skips written fractions instead of misreading them', () => {
    // regression: "1/2 hour" matched as "2 hour" and offered a 2-hour timer
    expect(detectTimers('Rest 1/2 hour')).toEqual([]);
    expect(detectTimers('Rest 1 1/2 hours')).toEqual([]);
  });
  it('ignores numbers that are not durations', () => {
    expect(detectTimers('Add 200 g flour and 2 eggs at 180 degrees')).toEqual([]);
  });
});

describe('formatClock', () => {
  it('formats minutes and hours', () => {
    expect(formatClock(90)).toBe('1:30');
    expect(formatClock(3725)).toBe('1:02:05');
    expect(formatClock(-4)).toBe('0:00');
  });
});
