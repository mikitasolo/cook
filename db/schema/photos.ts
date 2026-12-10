import { sql } from 'drizzle-orm';
import { check, index, integer, pgTable, text, timestamp } from 'drizzle-orm/pg-core';
import { cookLogs } from './cookLogs';
import { recipes } from './recipes';
import { users } from './users';

/**
 * A photo file and who uploaded it. Uploaded first (`recipe_id` and
 * `cook_log_id` both null), then attached by id when a recipe or a cook log
 * entry is saved: only by its uploader while unattached, so nobody can attach,
 * and later delete, someone else's file. A photo belongs to at most one of
 * them (CHECK). Rows go with their recipe or entry; the files are freed by the
 * code that deletes (lib/photos/data.ts).
 */
export const photos = pgTable(
  'photos',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    ownerId: text('owner_id').references(() => users.id, { onDelete: 'set null' }),
    recipeId: text('recipe_id').references(() => recipes.id, { onDelete: 'cascade' }),
    cookLogId: text('cook_log_id').references(() => cookLogs.id, { onDelete: 'cascade' }),
    /** Order within the recipe (0 is the cover) or the log entry. */
    position: integer('position').notNull().default(0),
    storageKey: text('storage_key').notNull().unique(),
    url: text('url').notNull(),
    width: integer('width').notNull(),
    height: integer('height').notNull(),
    bytes: integer('bytes').notNull(),
    createdAt: timestamp('created_at', { mode: 'date', withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('photos_recipe_idx').on(table.recipeId, table.position),
    index('photos_cook_log_idx').on(table.cookLogId, table.position),
    index('photos_owner_idx').on(table.ownerId),
    check('photos_one_parent_check', sql`${table.recipeId} is null or ${table.cookLogId} is null`),
  ]
);

export type Photo = typeof photos.$inferSelect;
