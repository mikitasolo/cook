ALTER TABLE "photos" ADD COLUMN "cook_log_id" text;--> statement-breakpoint
ALTER TABLE "photos" ADD CONSTRAINT "photos_cook_log_id_cook_logs_id_fk" FOREIGN KEY ("cook_log_id") REFERENCES "public"."cook_logs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "photos_cook_log_idx" ON "photos" USING btree ("cook_log_id","position");--> statement-breakpoint
ALTER TABLE "photos" ADD CONSTRAINT "photos_one_parent_check" CHECK ("photos"."recipe_id" is null or "photos"."cook_log_id" is null);