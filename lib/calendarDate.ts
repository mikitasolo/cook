/**
 * Calendar dates ("the day it was cooked") as `YYYY-MM-DD` strings: the same
 * day in every time zone, never shifted by one around midnight
 * (docs/agents/backend.md). Never turn one into a `Date` in local time.
 */
export type CalendarDate = string;

const PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isCalendarDate(value: unknown): value is CalendarDate {
  if (typeof value !== 'string') return false;
  const match = PATTERN.exec(value);
  if (!match) return false;
  const [y, m, d] = match.slice(1).map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

/** Today where the viewer is (client side), or in `timeZone`. */
export function todayIn(timeZone?: string, now = new Date()): CalendarDate {
  // en-CA formats as YYYY-MM-DD.
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

/** `days` after `date` (negative for before). */
export function addDays(date: CalendarDate, days: number): CalendarDate {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** "9 Dec 2026"; the year is left out when it's `currentYear`. */
export function formatCalendarDate(
  date: CalendarDate,
  currentYear?: number,
  locale = 'en-GB'
): string {
  // English dates read "9 Dec 2026" (day first), not the US order plain "en" gives.
  if (locale === 'en') locale = 'en-GB';
  const [y, m, d] = date.split('-').map(Number);
  return new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    year: y === currentYear ? undefined : 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(y, m - 1, d)));
}
