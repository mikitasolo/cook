import { index, pgTable, primaryKey, text, timestamp } from 'drizzle-orm/pg-core';
import { cookbooks } from './cookbooks';
import { users } from './users';

/**
 * When a person last opened a cookbook's page (lib/activity/unread.ts), for the
 * unread dot on the home shelf. One row per person per cookbook, the owner
 * included (they have no member row). Gone with the cookbook or the account;
 * reading it is re-checked against the cookbook's access.
 */
export const cookbookVisits = pgTable(
  'cookbook_visits',
  {
    cookbookId: text('cookbook_id')
      .notNull()
      .references(() => cookbooks.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    seenAt: timestamp('seen_at', { mode: 'date', withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.cookbookId, table.userId] }),
    index('cookbook_visits_user_idx').on(table.userId),
  ]
);
