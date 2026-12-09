import { index, integer, jsonb, pgTable, text, timestamp } from 'drizzle-orm/pg-core';
import type { IngredientLine, StepLine } from '@/lib/recipes/types';
import { cookbooks } from './cookbooks';
import { users } from './users';

/**
 * A recipe, inside exactly one cookbook (deleted with it). Ingredients and
 * steps are ordered JSON arrays validated by `recipeInputSchema`
 * (lib/recipes/types.ts), so a whole recipe saves atomically.
 */
export const recipes = pgTable(
  'recipes',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    cookbookId: text('cookbook_id')
      .notNull()
      .references(() => cookbooks.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    description: text('description'),
    servings: integer('servings'),
    prepMinutes: integer('prep_minutes'),
    cookMinutes: integer('cook_minutes'),
    ingredients: jsonb('ingredients').$type<IngredientLine[]>().notNull().default([]),
    steps: jsonb('steps').$type<StepLine[]>().notNull().default([]),
    notes: text('notes'),
    sourceUrl: text('source_url'),
    /** Who added it; kept if they leave, nulled if their account goes. */
    createdBy: text('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { mode: 'date', withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { mode: 'date', withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('recipes_cookbook_idx').on(table.cookbookId, table.createdAt)]
);

export type Recipe = typeof recipes.$inferSelect;
