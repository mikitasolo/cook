import { sql } from 'drizzle-orm';
import { check, index, pgTable, primaryKey, text, timestamp } from 'drizzle-orm/pg-core';
import { recipes } from './recipes';
import { users } from './users';

/** The marks a person can put on a recipe (lib/recipes/marks.ts). */
export const RECIPE_MARK_KINDS = ['favorite', 'want'] as const;
export type RecipeMarkKind = (typeof RECIPE_MARK_KINDS)[number];

/**
 * A person's private mark on a recipe: a favourite, or one they want to cook.
 * Nobody else ever reads them. Gone with the recipe or the account; reading
 * them is re-checked against the cookbook's access, so losing access hides them.
 */
export const recipeMarks = pgTable(
  'recipe_marks',
  {
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    recipeId: text('recipe_id')
      .notNull()
      .references(() => recipes.id, { onDelete: 'cascade' }),
    kind: text('kind').$type<RecipeMarkKind>().notNull(),
    createdAt: timestamp('created_at', { mode: 'date', withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.recipeId, table.kind] }),
    index('recipe_marks_recipe_idx').on(table.recipeId),
    check('recipe_marks_kind_check', sql`${table.kind} in ('favorite', 'want')`),
  ]
);

export type RecipeMark = typeof recipeMarks.$inferSelect;
