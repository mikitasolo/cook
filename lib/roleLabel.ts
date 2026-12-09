import type { CookbookRole } from './access';

/** How a role reads to people: what it lets you do, not a title. */
export function roleLabel(role: CookbookRole): string {
  return { owner: 'Owner', editor: 'Can edit', viewer: 'Can view' }[role];
}
