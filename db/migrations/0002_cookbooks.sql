CREATE TABLE "cookbook_members" (
	"cookbook_id" text NOT NULL,
	"user_id" text NOT NULL,
	"role" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cookbook_members_cookbook_id_user_id_pk" PRIMARY KEY("cookbook_id","user_id"),
	CONSTRAINT "cookbook_members_role_check" CHECK ("cookbook_members"."role" in ('editor', 'viewer'))
);
--> statement-breakpoint
CREATE TABLE "cookbooks" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"owner_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "cookbook_members" ADD CONSTRAINT "cookbook_members_cookbook_id_cookbooks_id_fk" FOREIGN KEY ("cookbook_id") REFERENCES "public"."cookbooks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cookbook_members" ADD CONSTRAINT "cookbook_members_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cookbooks" ADD CONSTRAINT "cookbooks_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "cookbook_members_user_idx" ON "cookbook_members" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "cookbooks_owner_idx" ON "cookbooks" USING btree ("owner_id");