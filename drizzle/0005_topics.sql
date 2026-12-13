ALTER TYPE "public"."item_type" ADD VALUE 'skill' BEFORE 'other';--> statement-breakpoint
CREATE TABLE "item_topic" (
	"item_id" uuid NOT NULL,
	"category_id" uuid NOT NULL,
	CONSTRAINT "item_topic_item_id_category_id_pk" PRIMARY KEY("item_id","category_id")
);
--> statement-breakpoint
ALTER TABLE "save" ADD COLUMN "topics" text[] DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE "item_topic" ADD CONSTRAINT "item_topic_item_id_item_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."item"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "item_topic" ADD CONSTRAINT "item_topic_category_id_category_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."category"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "item_topic_category_id_index" ON "item_topic" USING btree ("category_id");--> statement-breakpoint
-- "AI tools" was too narrow: AI is a topic, and a tool is a type.
UPDATE "category" SET "slug" = 'tech/ai', "name" = 'AI' WHERE "slug" = 'tech/ai-tools';--> statement-breakpoint
-- Every item starts with its main category as its only topic.
INSERT INTO "item_topic" ("item_id", "category_id")
SELECT "id", "category_id" FROM "item"
ON CONFLICT DO NOTHING;
