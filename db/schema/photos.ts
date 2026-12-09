import { index, integer, pgTable, text, timestamp } from 'drizzle-orm/pg-core';
import { recipes } from './recipes';
import { users } from './users';

/**
 * A photo file and who uploaded it. Uploaded first (`recipe_id` null), then
 * attached by id when a recipe is saved: only by its uploader while unattached,
 * so nobody can attach, and later delete, someone else's file. Rows go with
 * their recipe; the files are freed by the code that deletes (lib/photos/data.ts).
 */
export const photos = pgTable(
  'photos',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    ownerId: text('owner_id').references(() => users.id, { onDelete: 'set null' }),
    recipeId: text('recipe_id').references(() => recipes.id, { onDelete: 'cascade' }),
    /** Order within the recipe; 0 is the cover. */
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
    index('photos_owner_idx').on(table.ownerId),
  ]
);

export type Photo = typeof photos.$inferSelect;
