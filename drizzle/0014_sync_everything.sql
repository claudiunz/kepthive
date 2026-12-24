ALTER TABLE "inbox_link" ADD COLUMN "synced_at" timestamp;--> statement-breakpoint
ALTER TABLE "note" ADD COLUMN "synced_at" timestamp;--> statement-breakpoint
ALTER TABLE "project" ADD COLUMN "synced_at" timestamp;--> statement-breakpoint
ALTER TABLE "sync_target" ADD COLUMN "received_at" timestamp;