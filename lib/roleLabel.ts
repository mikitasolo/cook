import type { CookbookRole } from './access';
import type { Translate } from './i18n/translate';
import { tEn } from './i18n/translate';

/** How a role reads to people: what it lets you do, not a title. */
export function roleLabel(role: CookbookRole, t: Translate = tEn): string {
  return t(`role.${role}`);
}
