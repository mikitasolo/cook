import { sql } from 'drizzle-orm';
import { check, date, index, pgTable, text, timestamp, unique } from 'drizzle-orm/pg-core';
import { cookLogs } from './cookLogs';
import { recipes } from './recipes';
import { users } from './users';

/**
 * A recipe someone plans to cook on a calendar day: their own meal plan, which
 * nobody else ever reads. Gone with the recipe (and so with its cookbook) or
 * the account; reading it is re-checked against the cookbook's access, so
 * losing access hides the entry. `cookLogId` is the cook log entry made from
 * it ("Cooked"), cleared if that entry is deleted.
 */
export const mealPlanEntries = pgTable(
  'meal_plan_entries',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    recipeId: text('recipe_id')
      .notNull()
      .references(() => recipes.id, { onDelete: 'cascade' }),
    /** A calendar date, YYYY-MM-DD, never a timestamp. */
    day: date('day', { mode: 'string' }).notNull(),
    cookLogId: text('cook_log_id').references(() => cookLogs.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { mode: 'date', withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique('meal_plan_entries_user_day_recipe_unique').on(table.userId, table.day, table.recipeId),
    index('meal_plan_entries_recipe_idx').on(table.recipeId),
    index('meal_plan_entries_cook_log_idx').on(table.cookLogId),
  ]
);

export type MealPlanEntry = typeof mealPlanEntries.$inferSelect;
