CREATE TABLE "cookbook_visits" (
	"cookbook_id" text NOT NULL,
	"user_id" text NOT NULL,
	"seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cookbook_visits_cookbook_id_user_id_pk" PRIMARY KEY("cookbook_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "cookbook_visits" ADD CONSTRAINT "cookbook_visits_cookbook_id_cookbooks_id_fk" FOREIGN KEY ("cookbook_id") REFERENCES "public"."cookbooks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cookbook_visits" ADD CONSTRAINT "cookbook_visits_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "cookbook_visits_user_idx" ON "cookbook_visits" USING btree ("user_id");--> statement-breakpoint
-- Everyone starts caught up: without this, every shared cookbook would show a dot on the day this ships.
INSERT INTO "cookbook_visits" ("cookbook_id", "user_id")
SELECT "id", "owner_id" FROM "cookbooks"
UNION
SELECT "cookbook_id", "user_id" FROM "cookbook_members"
ON CONFLICT DO NOTHING;
