ALTER TABLE "contribution" ADD COLUMN "topics" text[] DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE "save" DROP COLUMN "topics";