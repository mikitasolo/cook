import { describe, expect, it } from 'vitest';
import { negotiateLocale, resolveLocale } from '@/lib/i18n/config';
import { en, type MessageKey } from '@/lib/i18n/messages/en';
import { ru } from '@/lib/i18n/messages/ru';
import { translate } from '@/lib/i18n/translate';

describe('translate', () => {
  it('looks a message up in the locale and fills placeholders', () => {
    expect(translate('en', 'home.greeting', { name: 'Olga' })).toBe('Hi, Olga');
    expect(translate('ru', 'home.greeting', { name: 'Ольга' })).toBe('Привет, Ольга');
  });

  it('picks Russian plural forms: one, few, many', () => {
    const forms = (n: number) => translate('ru', 'cookbook.recipes', { count: n });
    expect(forms(1)).toBe('1 рецепт');
    expect(forms(21)).toBe('21 рецепт');
    expect(forms(2)).toBe('2 рецепта');
    expect(forms(24)).toBe('24 рецепта');
    expect(forms(5)).toBe('5 рецептов');
    expect(forms(11)).toBe('11 рецептов');
    expect(forms(14)).toBe('14 рецептов');
    expect(forms(0)).toBe('0 рецептов');
  });

  it('picks English plural forms: one, other', () => {
    expect(translate('en', 'cookbook.recipes', { count: 1 })).toBe('1 recipe');
    expect(translate('en', 'cookbook.recipes', { count: 2 })).toBe('2 recipes');
  });

  it('falls back to English for a key a locale lacks, then to the key itself', () => {
    const key = 'ui.close' as MessageKey;
    const saved = ru[key];
    delete (ru as Partial<typeof ru>)[key];
    try {
      expect(translate('ru', key)).toBe('Close');
    } finally {
      ru[key] = saved;
    }
    expect(translate('en', 'no.such.key' as MessageKey)).toBe('no.such.key');
  });

  it('leaves an unfilled placeholder visible', () => {
    expect(translate('en', 'home.greeting')).toBe('Hi, {name}');
  });

  it('has a Russian message for every English key, with the same placeholders', () => {
    const placeholders = (m: unknown) =>
      JSON.stringify(m)
        .match(/\{\w+\}/g)
        ?.sort() ?? [];
    for (const key of Object.keys(en) as MessageKey[]) {
      expect(ru[key], key).toBeDefined();
      if (typeof en[key] === 'string')
        expect(placeholders(ru[key]), key).toEqual(placeholders(en[key]));
      else for (const form of Object.values(ru[key])) expect(form, key).toContain('{count}');
    }
  });
});

describe('locale negotiation', () => {
  it('follows Accept-Language by quality, then order', () => {
    expect(negotiateLocale('ru-RU,ru;q=0.9,en;q=0.8')).toBe('ru');
    expect(negotiateLocale('en-US,en;q=0.9,ru;q=0.8')).toBe('en');
    expect(negotiateLocale('de;q=0.9, ru;q=0.5')).toBe('ru');
    expect(negotiateLocale('ru;q=0, en')).toBe('en');
  });

  it('defaults to English for nothing, junk or an unsupported language', () => {
    expect(negotiateLocale(null)).toBe('en');
    expect(negotiateLocale('')).toBe('en');
    expect(negotiateLocale('fr-FR,de;q=0.8')).toBe('en');
    expect(negotiateLocale(';;q=x,,')).toBe('en');
  });

  it('lets the cookie win over the header, ignoring a stale cookie', () => {
    expect(resolveLocale('en', 'ru')).toBe('en');
    expect(resolveLocale('ru', 'en')).toBe('ru');
    expect(resolveLocale('xx', 'ru')).toBe('ru');
    expect(resolveLocale(undefined, 'ru')).toBe('ru');
  });
});
