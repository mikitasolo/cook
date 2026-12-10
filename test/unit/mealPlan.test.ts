import { describe, expect, it } from 'vitest';
import { addPlanToList } from '@/lib/mealPlan/shopping';
import {
  formatDayMonth,
  formatWeekday,
  formatWeekRange,
  isPlanDay,
  weekDays,
  weekFromParam,
  weekStart,
} from '@/lib/mealPlan/week';
import type { IngredientLine } from '@/lib/recipes/types';

describe('meal plan weeks', () => {
  it('starts every week on Monday, across months and years', () => {
    expect(weekStart('2026-12-07')).toBe('2026-12-07'); // a Monday
    expect(weekStart('2026-12-10')).toBe('2026-12-07');
    expect(weekStart('2026-12-13')).toBe('2026-12-07'); // a Sunday
    expect(weekStart('2027-01-01')).toBe('2026-12-28');
    expect(weekStart('2024-03-01')).toBe('2024-02-26'); // past a leap day
  });

  it('lists the seven days of a week', () => {
    expect(weekDays('2026-12-28')).toEqual([
      '2026-12-28',
      '2026-12-29',
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
      '2027-01-02',
      '2027-01-03',
    ]);
  });

  it('reads ?week= as any day of the week, falling back to this week', () => {
    const today = '2026-12-10';
    expect(weekFromParam('2026-12-16', today)).toBe('2026-12-14');
    expect(weekFromParam(['2026-12-16', '2027-01-01'], today)).toBe('2026-12-14');
    for (const bad of [
      undefined,
      '',
      'next',
      '2026-13-01',
      '2026-02-30',
      '1899-12-31',
      '9999-01-01',
    ])
      expect(weekFromParam(bad, today)).toBe('2026-12-07');
  });

  it('accepts only real calendar dates in range as plan days', () => {
    expect(isPlanDay('2026-12-10')).toBe(true);
    expect(isPlanDay('2026-02-29')).toBe(false);
    expect(isPlanDay('1899-12-31')).toBe(false);
    expect(isPlanDay('3000-01-01')).toBe(false);
    expect(isPlanDay(20261210)).toBe(false);
  });

  it('names days in the interface language, never shifted by a time zone', () => {
    expect(formatWeekday('2026-12-07', 'en-GB')).toBe('Monday');
    expect(formatWeekday('2026-12-07', 'ru')).toBe('понедельник');
    expect(formatDayMonth('2026-12-07', 'en-GB')).toBe('7 December');
    expect(formatWeekRange('2026-12-07', 'en-GB')).toMatch(/^7\s*–\s*13 Dec 2026$/);
  });
});

describe('addPlanToList', () => {
  const item = (name: string, quantity: string | null, unit: string | null = null) =>
    ({ id: name, kind: 'item', name, quantity, unit, note: null }) as IngredientLine;

  it("adds every planned recipe's ingredients, once per time it's planned", () => {
    const soup = { title: 'Soup', ingredients: [item('beets', '2'), item('onion', '1')] };
    const pie = {
      title: 'Pie',
      ingredients: [
        { id: 's', kind: 'section', title: 'Dough' } as IngredientLine,
        item('flour', '200', 'g'),
      ],
    };
    const { list, added } = addPlanToList([], [soup, pie, soup]);
    expect(list.map((i) => [i.name, i.quantity, i.unit, i.from])).toEqual([
      ['beets', '4', null, ['Soup']],
      ['onion', '2', null, ['Soup']],
      ['flour', '200', 'g', ['Pie']],
    ]);
    expect(added).toBeGreaterThan(0);
  });

  it('adds nothing for an empty week', () => {
    expect(addPlanToList([], [])).toEqual({ list: [], added: 0 });
  });
});
