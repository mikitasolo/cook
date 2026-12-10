import { escapeHtml } from '@/lib/email/escape';
import type { RenderedEmail } from '@/lib/email/signInEmail';
import type { Locale } from '@/lib/i18n/config';
import type { MessageKey } from '@/lib/i18n/messages/en';
import { translate, type Params } from '@/lib/i18n/translate';

export type DigestItem =
  | {
      kind: 'recipeAdded' | 'cooked';
      at: Date;
      actorName: string | null;
      recipeId: string;
      recipeTitle: string;
    }
  | { kind: 'joined'; at: Date; actorName: string | null };

export interface DigestCookbook {
  id: string;
  name: string;
  /** Newest first, at most ITEMS_PER_COOKBOOK. */
  items: DigestItem[];
  /** Events left out of `items`. */
  more: number;
}

/**
 * A message as HTML. String values (names, titles) are filled in after the
 * escaping, through markers, so the translation's own text and every user
 * value are escaped exactly once and a value is never read as part of the
 * template. Numbers stay numbers, so plural forms still pick by `count`.
 */
function htmlMessage(locale: Locale, key: MessageKey, params: Params = {}): string {
  const names = Object.keys(params).filter((name) => typeof params[name] === 'string');
  const markers = Object.fromEntries(names.map((name, i) => [name, `\u0001${i}\u0001`]));
  return escapeHtml(translate(locale, key, { ...params, ...markers })).replace(
    /\u0001(\d+)\u0001/g,
    (_whole, index: string) =>
      `<strong>${escapeHtml(String(params[names[Number(index)]]))}</strong>`
  );
}

function itemKey(item: DigestItem): MessageKey {
  if (item.kind === 'recipeAdded') return 'digest.email.recipeAdded';
  if (item.kind === 'cooked') return 'digest.email.cooked';
  return 'digest.email.joined';
}

function itemParams(locale: Locale, item: DigestItem): Params {
  const name = item.actorName?.trim() || translate(locale, 'digest.email.someone');
  return item.kind === 'joined' ? { name } : { name, recipe: item.recipeTitle };
}

/**
 * The weekly email (COOK-31), in the recipient's language. Its subject carries
 * no free text; every user value is escaped in the HTML; there's a text part.
 * `link` (what the console transport prints) is the app, never the
 * unsubscribe link, which carries a token.
 */
export function digestEmail(
  locale: Locale,
  cookbooks: DigestCookbook[],
  origin: string,
  unsubscribeUrl: string
): RenderedEmail {
  const t = (key: MessageKey, params?: Params) => translate(locale, key, params);
  const home = `${origin}/`;
  const subject = t('digest.email.subject');

  const text = [
    t('digest.email.heading'),
    '',
    t('digest.email.intro'),
    ...cookbooks.flatMap((cookbook) => [
      '',
      `${cookbook.name}: ${origin}/cookbooks/${cookbook.id}`,
      ...cookbook.items.map((item) => `- ${t(itemKey(item), itemParams(locale, item))}`),
      ...(cookbook.more ? [`- ${t('digest.email.more', { count: cookbook.more })}`] : []),
    ]),
    '',
    `${t('digest.email.open')}: ${home}`,
    '',
    t('digest.email.why'),
    `${t('digest.email.unsubscribe')}: ${unsubscribeUrl}`,
  ].join('\n');

  const sections = cookbooks
    .map((cookbook) => {
      const lines = cookbook.items
        .map(
          (item) =>
            `<li style="margin:0 0 6px;">${htmlMessage(locale, itemKey(item), itemParams(locale, item))}</li>`
        )
        .concat(
          cookbook.more
            ? [
                `<li style="margin:0 0 6px;color:#8a7d72;">${htmlMessage(locale, 'digest.email.more', { count: cookbook.more })}</li>`,
              ]
            : []
        )
        .join('');
      return `<tr><td style="padding-top:20px;">
              <a href="${escapeHtml(`${origin}/cookbooks/${cookbook.id}`)}" style="font-family:Georgia,'Times New Roman',serif;font-size:19px;line-height:26px;color:#2b2420;text-decoration:none;">${escapeHtml(cookbook.name)}</a>
              <ul style="margin:8px 0 0;padding:0 0 0 20px;font-size:15px;line-height:22px;color:#2b2420;">${lines}</ul>
            </td></tr>`;
    })
    .join('');

  const html = `<!doctype html>
<html lang="${locale}">
  <body style="margin:0;padding:0;background:#f6f1e9;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f6f1e9;padding:32px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#fffdf9;border:1px solid #e7dccb;border-radius:16px;padding:32px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#2b2420;">
            <tr><td style="font-family:Georgia,'Times New Roman',serif;font-size:24px;line-height:32px;padding-bottom:8px;">${escapeHtml(t('digest.email.heading'))}</td></tr>
            <tr><td style="font-size:15px;line-height:24px;color:#5d524a;">${escapeHtml(t('digest.email.intro'))}</td></tr>
            ${sections}
            <tr><td style="padding-top:28px;padding-bottom:24px;"><a href="${escapeHtml(home)}" style="display:inline-block;background:#b5532a;color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;line-height:20px;padding:12px 20px;border-radius:10px;">${escapeHtml(t('digest.email.open'))}</a></td></tr>
            <tr><td style="font-size:13px;line-height:20px;color:#8a7d72;">${escapeHtml(t('digest.email.why'))} <a href="${escapeHtml(unsubscribeUrl)}" style="color:#8a7d72;">${escapeHtml(t('digest.email.unsubscribe'))}</a></td></tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  return { kind: 'weekly-digest', subject, html, text, link: home };
}
