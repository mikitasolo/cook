import { describe, expect, it } from 'vitest';
import { negotiateLocale, resolveLocale } from '@/lib/i18n/config';
import { en, type MessageKey } from '@/lib/i18n/messages/en';
import { ru } from '@/lib/i18n/messages/ru';
import { formatCalendarDate } from '@/lib/calendarDate';
import { localizeText, translate, translator } from '@/lib/i18n/translate';
import { retryAfterText } from '@/lib/rateLimit';
import { formatMinutes } from '@/lib/recipes/format';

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

describe('translated helpers', () => {
  const ruT = translator('ru');

  it('translates a schema message by its English text, numbers included', () => {
    expect(localizeText('ru', 'Give the recipe a name')).toBe('Введите название рецепта');
    expect(localizeText('ru', 'At most 10 tags')).toBe('Максимум тегов: 10');
    expect(localizeText('ru', 'Keep it under 60 characters')).toBe('Максимум символов: 60');
    expect(localizeText('ru', 'Something unknown')).toBe('Something unknown');
    expect(localizeText('en', 'At most 10 tags')).toBe('At most 10 tags');
  });

  it('has a Russian text for every message the recipe and log schemas can give', async () => {
    const { recipeInputSchema, fieldErrors } = await import('@/lib/recipes/types');
    const bad = recipeInputSchema.safeParse({
      title: '',
      description: '',
      notes: '',
      sourceUrl: 'ftp://x',
      cookMinutes: '',
      servings: '0',
      prepMinutes: -1,
      ingredients: [
        { kind: 'item', id: 'a', name: '', quantity: '', unit: '', note: '' },
        { kind: 'section', id: 'b', title: '' },
      ],
      steps: [
        { kind: 'step', id: 'c', text: '' },
        { kind: 'section', id: 'd', title: '' },
      ],
      tags: [],
      photos: [],
    });
    expect(bad.success).toBe(false);
    if (bad.success) return;
    const messages = Object.values(fieldErrors(bad.error));
    expect(messages.length).toBeGreaterThan(3);
    for (const message of messages) expect(localizeText('ru', message), message).not.toBe(message);
  });

  it('writes durations, waits and plurals in the locale', () => {
    expect(formatMinutes(75, ruT)).toBe('1 ч 15 мин');
    expect(formatMinutes(45)).toBe('45 min');
    expect(retryAfterText(20, ruT)).toBe('через минуту');
    expect(retryAfterText(121, ruT)).toBe('через 3 минуты');
    expect(retryAfterText(300, ruT)).toBe('через 5 минут');
    expect(ruT('recipe.people', { count: 2 })).toBe('2 человека');
    expect(ruT('recipe.people', { count: 5 })).toBe('5 человек');
    expect(ruT('recipe.people', { count: 21 })).toBe('21 человек');
  });

  it('formats calendar dates in the locale', () => {
    expect(formatCalendarDate('2026-12-09', 2025, 'en')).toBe('9 Dec 2026');
    expect(formatCalendarDate('2026-12-09', 2026, 'ru')).toMatch(/9 дек/);
  });
});
