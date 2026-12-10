import { tEn, type Translate } from '@/lib/i18n/translate';

/**
 * What the activity feed says about who did something. Pure, so the page and
 * its tests agree. People are named by display name only, never email.
 */
export interface ActivityActor {
  /** Display name, or null when their account is gone (or never named). */
  actorName: string | null;
  /** The viewer did it themselves. */
  mine: boolean;
}

export function actorLabel({ actorName, mine }: ActivityActor, t: Translate = tEn): string {
  if (mine) return t('common.you');
  return actorName?.trim() || t('common.someone');
}

/** The UTC calendar day of a moment, for showing when something happened. */
export function dayOf(moment: Date): string {
  return moment.toISOString().slice(0, 10);
}
