import { pgTable, text, timestamp } from 'drizzle-orm/pg-core';

/**
 * A person with an account. Column names follow what the Auth.js Drizzle
 * adapter expects (COOK-3), so it can use this table as is.
 *
 * `email` is private to its owner: never answer it to anyone else
 * (docs/agents/invariants.md). Others see `name`.
 */
export const users = pgTable('users', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  name: text('name'),
  email: text('email').notNull().unique(),
  emailVerified: timestamp('email_verified', { mode: 'date', withTimezone: true }),
  image: text('image'),
  createdAt: timestamp('created_at', { mode: 'date', withTimezone: true }).notNull().defaultNow(),
});

export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;
