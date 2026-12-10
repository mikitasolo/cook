/** A string, or plural forms keyed by Intl.PluralRules category (`other` is required). */
export type Message =
  string | ({ other: string } & Partial<Record<'zero' | 'one' | 'two' | 'few' | 'many', string>>);
