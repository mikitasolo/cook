import { tEn, type Translate } from '@/lib/i18n/translate';
import type { IngredientItem } from './types';

/** "75" → "1 h 15 min"; "45" → "45 min"; "120" → "2 h" (Russian: "1 ч 15 мин"). */
export function formatMinutes(minutes: number, t: Translate = tEn): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return t('time.min', { m });
  return m === 0 ? t('time.h', { h }) : t('time.hMin', { h, m });
}

/** Prep + cook, or whichever is known; null when neither is. */
export function totalMinutes(prep: number | null, cook: number | null): number | null {
  if (prep == null && cook == null) return null;
  return (prep ?? 0) + (cook ?? 0);
}

/** The amount part of an ingredient line: "200 g", "2", "a pinch" style, or empty. */
export function formatAmount(item: Pick<IngredientItem, 'quantity' | 'unit'>): string {
  return [item.quantity, item.unit].filter(Boolean).join(' ');
}

/** A recipe's host for its source link ("www.bbcgoodfood.com" → "bbcgoodfood.com"). */
export function sourceHost(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}
