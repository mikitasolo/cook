import { sql } from 'drizzle-orm';
import { boolean, check, pgTable, text, timestamp } from 'drizzle-orm/pg-core';
import { users } from './users';

/**
 * Who gets the weekly email of activity in their cookbooks (COOK-31). Off
 * unless a row says `enabled`; no row (the default) means never turned on.
 * Turning it off, by the account page or the email's unsubscribe link, keeps
 * the row with `enabled = false`, so `lastCheckedAt` survives and switching
 * off and on can't send the same week twice. Gone with the account.
 *
 * `locale` is the interface language when they last turned it on or switched
 * language, so the email speaks it. `lastCheckedAt` is when the last weekly run
 * claimed them (whether or not there was anything to send): the next digest
 * covers what happened after it, and a second run in the same week finds them
 * already claimed.
 */
export const emailDigests = pgTable(
  'email_digests',
  {
    userId: text('user_id')
      .primaryKey()
      .references(() => users.id, { onDelete: 'cascade' }),
    enabled: boolean('enabled').notNull().default(true),
    locale: text('locale').notNull().default('en'),
    lastCheckedAt: timestamp('last_checked_at', { mode: 'date', withTimezone: true }),
    createdAt: timestamp('created_at', { mode: 'date', withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [check('email_digests_locale_check', sql`${table.locale} in ('en', 'ru')`)]
);

export type EmailDigest = typeof emailDigests.$inferSelect;
