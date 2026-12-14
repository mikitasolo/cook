import { BACKGROUND_SAVE_HEADER } from '@/lib/offline/constants';

/**
 * Whether a page request is a person opening the page, rather than something
 * fetching it in the background or ahead of time: the offline worker keeping
 * a copy (`BACKGROUND_SAVE_HEADER`) or the browser prefetching a link
 * (`Sec-Purpose` / `Purpose: prefetch`). Only a reader marks a cookbook seen
 * (the unread dot). Next's own router prefetch can't be told apart here (it
 * hides `next-router-prefetch` from `headers()`); its default prefetch of a
 * dynamic page doesn't render the page.
 */
export function isPersonReading(headers: Headers): boolean {
  if (headers.has(BACKGROUND_SAVE_HEADER)) return false;
  const purpose = `${headers.get('sec-purpose') ?? ''} ${headers.get('purpose') ?? ''}`;
  return !/\bprefetch\b/i.test(purpose);
}
