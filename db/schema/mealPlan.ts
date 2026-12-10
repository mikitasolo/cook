import { sql } from 'drizzle-orm';
import { check, date, index, pgTable, text, timestamp, unique } from 'drizzle-orm/pg-core';
import { cookbooks } from './cookbooks';
import { cookLogs } from './cookLogs';
import { recipes } from './recipes';
import { users } from './users';

/**
 * A recipe someone plans to cook on a calendar day. Private to the planner
 * (`cookbookId` null), or shared with everyone who can open the recipe's
 * cookbook (`cookbookId` = that cookbook). Gone with the recipe, the cookbook
 * or the account; reading it is re-checked against the cookbook's access, so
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
    /** Shared with this cookbook's members (always the recipe's own); null = private. */
    cookbookId: text('cookbook_id').references(() => cookbooks.id, { onDelete: 'cascade' }),
    cookLogId: text('cook_log_id').references(() => cookLogs.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { mode: 'date', withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique('meal_plan_entries_user_day_recipe_unique').on(table.userId, table.day, table.recipeId),
    index('meal_plan_entries_recipe_idx').on(table.recipeId),
    index('meal_plan_entries_cook_log_idx').on(table.cookLogId),
    index('meal_plan_entries_cookbook_day_idx').on(table.cookbookId, table.day),
  ]
);

export type MealPlanEntry = typeof mealPlanEntries.$inferSelect;
