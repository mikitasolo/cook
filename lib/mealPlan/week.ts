import { addDays, isCalendarDate, type CalendarDate } from '@/lib/calendarDate';

/**
 * The meal plan's weeks: pure calendar-date arithmetic on `YYYY-MM-DD`
 * strings, Monday to Sunday, never turned into a local-time `Date`.
 */

/** The earliest and latest days a recipe can be planned on. */
export const PLAN_MIN_DAY = '1900-01-01';
export const PLAN_MAX_DAY = '2999-12-31';

/** A day that can go on the plan: a real calendar date in range. */
export function isPlanDay(value: unknown): value is CalendarDate {
  return isCalendarDate(value) && value >= PLAN_MIN_DAY && value <= PLAN_MAX_DAY;
}

/** The Monday of the week `day` falls in. */
export function weekStart(day: CalendarDate): CalendarDate {
  const [y, m, d] = day.split('-').map(Number);
  // getUTCDay: Sunday 0 … Saturday 6; Monday-based offset 0 … 6.
  const offset = (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
  return addDays(day, -offset);
}

/** The seven days of the week starting on `start`. */
export function weekDays(start: CalendarDate): CalendarDate[] {
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

/**
 * The week a `?week=` parameter asks for, as its Monday: any day of it is
 * accepted; anything else (missing, malformed, out of range) is `today`'s week.
 */
export function weekFromParam(value: unknown, today: CalendarDate): CalendarDate {
  const day = Array.isArray(value) ? value[0] : value;
  if (isPlanDay(day)) {
    const start = weekStart(day);
    if (isPlanDay(start) && isPlanDay(addDays(start, 6))) return start;
  }
  return weekStart(today);
}

function utcDate(day: CalendarDate): Date {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

/** "Monday" in the interface's language. */
export function formatWeekday(day: CalendarDate, locale: string): string {
  return new Intl.DateTimeFormat(locale, { weekday: 'long', timeZone: 'UTC' }).format(utcDate(day));
}

/** "14 December" in the interface's language. */
export function formatDayMonth(day: CalendarDate, locale: string): string {
  return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(
    utcDate(day)
  );
}

/** "14 – 20 Dec 2026" for the week starting on `start`. */
export function formatWeekRange(start: CalendarDate, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).formatRange(utcDate(start), utcDate(addDays(start, 6)));
}
