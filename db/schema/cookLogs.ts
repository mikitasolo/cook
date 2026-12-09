import { sql } from 'drizzle-orm';
import { check, date, index, pgTable, smallint, text, timestamp } from 'drizzle-orm/pg-core';
import { recipes } from './recipes';
import { users } from './users';

/**
 * One time a recipe was cooked: by whom, on which calendar day, how it went.
 * Deleted with the recipe. If the cook's account goes, the entry stays
 * (family history) without a name.
 */
export const cookLogs = pgTable(
  'cook_logs',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    recipeId: text('recipe_id')
      .notNull()
      .references(() => recipes.id, { onDelete: 'cascade' }),
    userId: text('user_id').references(() => users.id, { onDelete: 'set null' }),
    /** A calendar date, YYYY-MM-DD, never a timestamp. */
    cookedOn: date('cooked_on', { mode: 'string' }).notNull(),
    rating: smallint('rating'),
    notes: text('notes'),
    createdAt: timestamp('created_at', { mode: 'date', withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { mode: 'date', withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('cook_logs_recipe_idx').on(table.recipeId, table.cookedOn),
    check(
      'cook_logs_rating_check',
      sql`${table.rating} is null or ${table.rating} between 1 and 5`
    ),
  ]
);

export type CookLog = typeof cookLogs.$inferSelect;
