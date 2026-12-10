import { z } from 'zod';
import { addDays, isCalendarDate, todayIn, type CalendarDate } from '@/lib/calendarDate';

export const LOG_NOTES_MAX = 2000;
/** A photo or three of how it came out (COOK-26). */
export const MAX_LOG_PHOTOS = 3;

/**
 * A cook log entry as submitted. The date can't be in the future: a day of
 * slack covers people a time zone ahead of the server's UTC.
 */
export function cookLogInputSchema(serverToday: CalendarDate = todayIn('UTC')) {
  return z.object({
    cookedOn: z
      .string()
      .refine(isCalendarDate, 'Pick a date')
      .refine((d) => d <= addDays(serverToday, 1), 'That’s in the future')
      .refine((d) => d >= '1900-01-01', 'Pick a date after 1900'),
    rating: z
      .union([z.number(), z.null()])
      .refine((r) => r === null || (Number.isInteger(r) && r >= 1 && r <= 5), 'Rate from 1 to 5'),
    notes: z
      .string()
      .transform((v) => v.trim())
      .pipe(z.string().max(LOG_NOTES_MAX, `Keep it under ${LOG_NOTES_MAX} characters`))
      .transform((v) => (v === '' ? null : v)),
    /** Photo ids in order, attached by setLogPhotos. */
    photos: z
      .array(z.object({ id: z.string().min(1).max(40) }))
      .max(MAX_LOG_PHOTOS, `At most ${MAX_LOG_PHOTOS} photos`)
      .default([])
      .transform((list) => list.map((photo) => photo.id)),
  });
}

export type CookLogInput = z.input<ReturnType<typeof cookLogInputSchema>>;
