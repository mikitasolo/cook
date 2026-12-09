ALTER TABLE "recipes" ADD COLUMN "tags" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "recipes" ADD COLUMN "search_text" text DEFAULT '' NOT NULL;--> statement-breakpoint
CREATE INDEX "recipes_tags_idx" ON "recipes" USING gin ("tags");--> statement-breakpoint
-- Backfill search text for recipes saved before this migration (the app writes it on every save from now on).
UPDATE "recipes" SET "search_text" = trim(regexp_replace(replace(lower(
  "title" || ' ' || coalesce("description", '') || ' ' ||
  coalesce((SELECT string_agg(line->>'name', ' ') FROM jsonb_array_elements("ingredients") AS line WHERE line->>'kind' = 'item'), '')
), 'ё', 'е'), '\s+', ' ', 'g')) WHERE "search_text" = '';
