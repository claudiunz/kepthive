ALTER TYPE "public"."item_type" ADD VALUE 'paper' BEFORE 'video';--> statement-breakpoint
ALTER TYPE "public"."item_type" ADD VALUE 'book' BEFORE 'video';--> statement-breakpoint
CREATE TABLE "project" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"user_id" text NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"description" text,
	"archived_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "item" ADD COLUMN "authors" text[] DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE "item" ADD COLUMN "published" text;--> statement-breakpoint
ALTER TABLE "item" ADD COLUMN "publisher" text;--> statement-breakpoint
ALTER TABLE "item" ADD COLUMN "doi" text;--> statement-breakpoint
ALTER TABLE "save" ADD COLUMN "project_id" uuid;--> statement-breakpoint
ALTER TABLE "project" ADD CONSTRAINT "project_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "project_user_id_slug_index" ON "project" USING btree ("user_id","slug");--> statement-breakpoint
ALTER TABLE "save" ADD CONSTRAINT "save_project_id_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."project"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "save_project_id_index" ON "save" USING btree ("project_id");--> statement-breakpoint
UPDATE "item" SET "authors" = ARRAY["author"] WHERE "author" IS NOT NULL;
