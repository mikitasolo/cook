import { sql } from 'drizzle-orm';
import { check, index, pgTable, primaryKey, text, timestamp } from 'drizzle-orm/pg-core';
import { users } from './users';

/**
 * A cookbook: the container recipes live in and the unit people are invited
 * to. Exactly one owner, by construction: `owner_id` here, never a member row.
 * Deleting a cookbook deletes everything in it (cascades from child tables).
 */
export const cookbooks = pgTable(
  'cookbooks',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    name: text('name').notNull(),
    ownerId: text('owner_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { mode: 'date', withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { mode: 'date', withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('cookbooks_owner_idx').on(table.ownerId)]
);

export const MEMBER_ROLES = ['editor', 'viewer'] as const;
export type MemberRole = (typeof MEMBER_ROLES)[number];

/** People a cookbook is shared with, and what they may do there. */
export const cookbookMembers = pgTable(
  'cookbook_members',
  {
    cookbookId: text('cookbook_id')
      .notNull()
      .references(() => cookbooks.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    role: text('role', { enum: MEMBER_ROLES }).notNull(),
    createdAt: timestamp('created_at', { mode: 'date', withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.cookbookId, table.userId] }),
    index('cookbook_members_user_idx').on(table.userId),
    check('cookbook_members_role_check', sql`${table.role} in ('editor', 'viewer')`),
  ]
);

export type Cookbook = typeof cookbooks.$inferSelect;
