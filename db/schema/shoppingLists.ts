import { sql } from 'drizzle-orm';
import { check, integer, jsonb, pgTable, text, timestamp } from 'drizzle-orm/pg-core';
import type { ShoppingItem } from '@/lib/shoppingList';
import { users } from './users';

/**
 * A person's shopping list (COOK-34): one row per person, the whole list saved
 * at once as a JSON array of lines (`lib/shoppingList.ts`), like a recipe's
 * ingredients. Nobody else ever reads it. It holds ingredient text only, never
 * a recipe id, so it can't leak a recipe someone later loses access to. Gone
 * with the account. `version` goes up by one on every save, so a save made
 * from a stale copy (another device or tab) is refused, not lost silently.
 */
export const shoppingLists = pgTable(
  'shopping_lists',
  {
    userId: text('user_id')
      .primaryKey()
      .references(() => users.id, { onDelete: 'cascade' }),
    items: jsonb('items').$type<ShoppingItem[]>().notNull().default([]),
    version: integer('version').notNull().default(0),
    updatedAt: timestamp('updated_at', { mode: 'date', withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check('shopping_lists_items_array_check', sql`jsonb_typeof(${table.items}) = 'array'`),
    check('shopping_lists_version_check', sql`${table.version} >= 0`),
  ]
);

export type ShoppingListRow = typeof shoppingLists.$inferSelect;
