import { describe, expect, it } from 'vitest';
import { addDays, formatCalendarDate, isCalendarDate, todayIn } from '@/lib/calendarDate';
import { cookLogInputSchema } from '@/lib/cookLog/input';

describe('calendar dates', () => {
  it('accepts real days only', () => {
    expect(isCalendarDate('2026-12-09')).toBe(true);
    expect(isCalendarDate('2024-02-29')).toBe(true);
    expect(isCalendarDate('2026-02-29')).toBe(false);
    expect(isCalendarDate('2026-13-01')).toBe(false);
    expect(isCalendarDate('9.12.2026')).toBe(false);
    expect(isCalendarDate(20261209)).toBe(false);
  });

  it('knows today in a time zone, so midnight never shifts the day', () => {
    const lateEvening = new Date('2026-12-09T23:30:00Z');
    expect(todayIn('UTC', lateEvening)).toBe('2026-12-09');
    expect(todayIn('Europe/Minsk', lateEvening)).toBe('2026-12-10');
    expect(todayIn('America/New_York', lateEvening)).toBe('2026-12-09');
  });

  it('adds days across months and years', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });

  it('formats without the year when it is this year', () => {
    expect(formatCalendarDate('2026-12-09', 2026)).toBe('9 Dec');
    expect(formatCalendarDate('2025-01-31', 2026)).toBe('31 Jan 2025');
  });
});

describe('cookLogInputSchema', () => {
  const schema = cookLogInputSchema('2026-12-09');

  it('normalises notes and allows no rating', () => {
    expect(schema.parse({ cookedOn: '2026-12-09', rating: null, notes: '  ' })).toEqual({
      cookedOn: '2026-12-09',
      rating: null,
      notes: null,
      photos: [],
    });
  });

  it('takes photo ids in order, at most three', () => {
    const base = { cookedOn: '2026-12-09', rating: null, notes: '' };
    expect(schema.parse({ ...base, photos: [{ id: 'b' }, { id: 'a' }] }).photos).toEqual([
      'b',
      'a',
    ]);
    const four = ['a', 'b', 'c', 'd'].map((id) => ({ id }));
    expect(schema.safeParse({ ...base, photos: four }).success).toBe(false);
    expect(schema.safeParse({ ...base, photos: [{ id: '' }] }).success).toBe(false);
  });

  it('allows tomorrow (time zones ahead of UTC) but nothing later', () => {
    expect(schema.safeParse({ cookedOn: '2026-12-10', rating: 5, notes: '' }).success).toBe(true);
    expect(schema.safeParse({ cookedOn: '2026-12-11', rating: 5, notes: '' }).success).toBe(false);
  });

  it.each([0, 6, 2.5])('refuses rating %s', (rating) => {
    expect(schema.safeParse({ cookedOn: '2026-12-01', rating, notes: '' }).success).toBe(false);
  });

  it('refuses a non-date and very old dates', () => {
    expect(schema.safeParse({ cookedOn: 'yesterday', rating: null, notes: '' }).success).toBe(
      false
    );
    expect(schema.safeParse({ cookedOn: '1850-01-01', rating: null, notes: '' }).success).toBe(
      false
    );
  });
});
