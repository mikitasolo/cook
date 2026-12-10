CREATE TABLE "recipe_marks" (
	"user_id" text NOT NULL,
	"recipe_id" text NOT NULL,
	"kind" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "recipe_marks_user_id_recipe_id_kind_pk" PRIMARY KEY("user_id","recipe_id","kind"),
	CONSTRAINT "recipe_marks_kind_check" CHECK ("recipe_marks"."kind" in ('favorite', 'want'))
);
--> statement-breakpoint
ALTER TABLE "recipe_marks" ADD CONSTRAINT "recipe_marks_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recipe_marks" ADD CONSTRAINT "recipe_marks_recipe_id_recipes_id_fk" FOREIGN KEY ("recipe_id") REFERENCES "public"."recipes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "recipe_marks_recipe_idx" ON "recipe_marks" USING btree ("recipe_id");