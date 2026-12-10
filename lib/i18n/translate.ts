import { DEFAULT_LOCALE, type Locale } from './config';
import { en, type MessageKey } from './messages/en';
import { ru } from './messages/ru';
import type { Message } from './messages/types';

const CATALOGS: Record<Locale, Partial<Record<MessageKey, Message>>> = { en, ru };

export type Params = Record<string, string | number>;
export type Translate = (key: MessageKey, params?: Params) => string;

/**
 * Looks a message up: the locale's own, else English, else the key itself (so a
 * gap shows up as a visible key rather than a crash). A message that is a set
 * of plural forms is picked by `params.count` with Intl.PluralRules (Russian
 * has one / few / many / other); `{name}` placeholders are filled from params.
 */
export function translate(locale: Locale, key: MessageKey, params: Params = {}): string {
  const message = CATALOGS[locale][key] ?? CATALOGS[DEFAULT_LOCALE][key];
  if (message === undefined) return key;
  let text: string;
  if (typeof message === 'string') {
    text = message;
  } else {
    // No count to choose by: the general form.
    const category =
      params.count === undefined
        ? 'other'
        : new Intl.PluralRules(locale).select(Number(params.count));
    text = message[category] ?? message.other;
  }
  return text.replace(/\{(\w+)\}/g, (whole, name: string) =>
    name in params ? String(params[name]) : whole
  );
}

export function translator(locale: Locale): Translate {
  return (key, params) => translate(locale, key, params);
}
