ALTER TABLE "item" ADD COLUMN "described_at" timestamp DEFAULT now();--> statement-breakpoint
ALTER TABLE "item" ADD COLUMN "describe_tried_at" timestamp;--> statement-breakpoint
CREATE INDEX "item_describe_tried_at_index" ON "item" USING btree ("describe_tried_at") WHERE "item"."described_at" is null;