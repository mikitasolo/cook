import { describe, expect, it } from 'vitest';
import { digestEmail, type DigestCookbook } from '@/lib/digest/email';

const at = new Date('2026-12-12T10:00:00Z');
const cookbook = (over: Partial<DigestCookbook> = {}): DigestCookbook => ({
  id: 'cb1',
  name: 'Family',
  items: [
    { kind: 'recipeAdded', at, actorName: 'Anna', recipeId: 'r1', recipeTitle: 'Borscht' },
    { kind: 'cooked', at, actorName: null, recipeId: 'r1', recipeTitle: 'Borscht' },
    { kind: 'joined', at, actorName: 'Boris' },
  ],
  more: 0,
  ...over,
});
const UNSUB = 'https://cook.test/unsubscribe#abc.def';

describe('digestEmail', () => {
  it('lists each cookbook’s events, in both parts, with the unsubscribe link', () => {
    const email = digestEmail('en', [cookbook()], 'https://cook.test', UNSUB);
    expect(email.kind).toBe('weekly-digest');
    expect(email.subject).toBe('This week in your cookbooks');
    expect(email.text).toContain('Family: https://cook.test/cookbooks/cb1');
    expect(email.text).toContain('- Anna added Borscht');
    expect(email.text).toContain('- Someone cooked Borscht');
    expect(email.text).toContain('- Boris joined');
    expect(email.text).toContain(UNSUB);
    expect(email.html).toContain('<strong>Anna</strong> added <strong>Borscht</strong>');
    expect(email.html).toContain(`href="${UNSUB}"`);
  });

  // The console transport prints `link`: never the one with a token in it.
  it('points `link` at the app, not the unsubscribe link', () => {
    expect(digestEmail('en', [cookbook()], 'https://cook.test', UNSUB).link).toBe(
      'https://cook.test/'
    );
  });

  it('escapes every user value in the HTML and keeps the subject free of them', () => {
    const evil = '<img src=x onerror=alert(1)>&"\'';
    const email = digestEmail(
      'en',
      [
        cookbook({
          name: evil,
          items: [
            { kind: 'recipeAdded', at, actorName: evil, recipeId: 'r1', recipeTitle: evil },
            // A value that looks like a placeholder or a marker stays text.
            { kind: 'joined', at, actorName: '{recipe}\u00010\u0001' },
          ],
        }),
      ],
      'https://cook.test',
      UNSUB
    );
    expect(email.html).not.toContain('<img');
    expect(email.html).toContain('&lt;img src=x onerror=alert(1)&gt;&amp;&quot;&#39;');
    expect(email.html).toContain('<strong>{recipe}\u00010\u0001</strong> joined');
    expect(email.subject).not.toContain('img');
  });

  it('counts what it left out, with plural forms', () => {
    const en = digestEmail('en', [cookbook({ more: 1 })], 'https://cook.test', UNSUB);
    expect(en.text).toContain('- and 1 more');
    const ru = digestEmail('ru', [cookbook({ more: 5 })], 'https://cook.test', UNSUB);
    expect(ru.text).toContain('и ещё 5 событий');
    expect(ru.html).toContain('и ещё 5 событий');
  });

  it('speaks Russian when the recipient chose it', () => {
    const email = digestEmail('ru', [cookbook()], 'https://cook.test', UNSUB);
    expect(email.subject).toBe('Неделя в ваших кулинарных книгах');
    expect(email.html).toContain('<html lang="ru">');
    expect(email.text).toContain('Новый рецепт Borscht от Anna');
    expect(email.text).toContain('Приготовлено: Borscht (Кто-то)');
  });
});
