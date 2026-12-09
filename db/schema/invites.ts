import { sql } from 'drizzle-orm';
import { check, index, pgTable, text, timestamp } from 'drizzle-orm/pg-core';
import { cookbooks, MEMBER_ROLES } from './cookbooks';
import { users } from './users';

/**
 * An invite link to a cookbook. Only a SHA-256 hash of the token is stored:
 * the token itself is shown once, to the owner who made it (lib/invites.ts).
 * Usable by anyone holding it until it expires or is revoked.
 */
export const inviteLinks = pgTable(
  'invite_links',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    cookbookId: text('cookbook_id')
      .notNull()
      .references(() => cookbooks.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull().unique(),
    role: text('role', { enum: MEMBER_ROLES }).notNull(),
    createdBy: text('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { mode: 'date', withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp('expires_at', { mode: 'date', withTimezone: true }).notNull(),
    revokedAt: timestamp('revoked_at', { mode: 'date', withTimezone: true }),
  },
  (table) => [
    index('invite_links_cookbook_idx').on(table.cookbookId),
    check('invite_links_role_check', sql`${table.role} in ('editor', 'viewer')`),
  ]
);

export type InviteLink = typeof inviteLinks.$inferSelect;
