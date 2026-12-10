import { DEFAULT_LOCALE, type Locale } from './config';
import { en, type MessageKey } from './messages/en';
import { ru } from './messages/ru';
import type { Message } from './messages/types';

const CATALOGS: Record<Locale, Partial<Record<MessageKey, Message>>> = { en, ru };

export type Params = Record<string, string | number>;
export type Translate = ((key: MessageKey, params?: Params) => string) & {
  /** The language this translator speaks (for Intl: dates, lists). */
  locale: Locale;
  /** A fixed English sentence from outside the catalog (a schema message) in this language, if the catalog has it. */
  text: (message: string) => string;
};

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
  return Object.assign((key: MessageKey, params?: Params) => translate(locale, key, params), {
    locale,
    text: (message: string) => localizeText(locale, message),
  });
}

/** The English translator: the default for presentational components rendered without one (tests). */
export const tEn = translator('en');

let REVERSE: Map<string, MessageKey> | undefined;

/** Schema messages that carry a number: matched by shape, the number passed on as `{n}`. */
const PATTERNS: [RegExp, MessageKey][] = [
  [/^At most (\d+)$/, 'val.atMost'],
  [/^At most (\d+) lines$/, 'val.atMostLines'],
  [/^At most (\d+) steps$/, 'val.atMostSteps'],
  [/^At most (\d+) photos$/, 'val.atMostPhotos'],
  [/^At most (\d+) tags$/, 'val.atMostTags'],
  [/^Keep tags under (\d+) characters$/, 'val.tagLength'],
  [/^Keep it under (\d+) characters$/, 'val.keepUnder'],
];

/**
 * A fixed English sentence (a validation message from a schema, say) in the
 * locale's language: found by its English text in the catalog, else returned
 * as it is. Keeps schemas free of the i18n layer.
 */
export function localizeText(locale: Locale, text: string): string {
  if (locale === DEFAULT_LOCALE) return text;
  for (const [pattern, key] of PATTERNS) {
    const match = pattern.exec(text);
    if (match) return translate(locale, key, { n: match[1] });
  }
  if (!REVERSE) {
    REVERSE = new Map();
    for (const [key, value] of Object.entries(en) as [MessageKey, Message][]) {
      if (typeof value === 'string' && !REVERSE.has(value)) REVERSE.set(value, key);
    }
  }
  const key = REVERSE.get(text);
  return key ? translate(locale, key) : text;
}
