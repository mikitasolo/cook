'use client';

import { useSyncExternalStore } from 'react';
import { formatCalendarDate, todayIn } from '@/lib/calendarDate';
import { useLocale } from '@/lib/i18n/client';

const noop = () => () => {};

/**
 * The day a moment fell on where the viewer is, like the cook log's "today"
 * (which the browser picks). The server, not knowing the viewer's time zone,
 * renders the UTC day; the browser swaps in its own after hydration.
 */
export function LocalDay({ at, currentYear }: { at: string; currentYear: number }) {
  const locale = useLocale();
  const day = useSyncExternalStore(
    noop,
    () => todayIn(undefined, new Date(at)),
    () => todayIn('UTC', new Date(at))
  );
  return (
    <time dateTime={day} className="text-sm text-muted">
      {formatCalendarDate(day, currentYear, locale === 'en' ? 'en-GB' : locale)}
    </time>
  );
}
