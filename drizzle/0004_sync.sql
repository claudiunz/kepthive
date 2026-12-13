CREATE TABLE "sync_target" (
	"user_id" text PRIMARY KEY NOT NULL,
	"url" text NOT NULL,
	"key" text NOT NULL,
	"username" text,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "save" ADD COLUMN "synced_at" timestamp;--> statement-breakpoint
ALTER TABLE "sync_target" ADD CONSTRAINT "sync_target_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;