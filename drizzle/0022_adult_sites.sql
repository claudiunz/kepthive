CREATE TYPE "public"."link_problem" AS ENUM('dangerous', 'adult');--> statement-breakpoint
ALTER TABLE "item" ADD COLUMN "adult_at" timestamp;--> statement-breakpoint
ALTER TABLE "report" ADD COLUMN "reason" "link_problem" DEFAULT 'dangerous' NOT NULL;--> statement-breakpoint
ALTER TABLE "site_check" ADD COLUMN "adult" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "site_check" ADD COLUMN "blocked_for" "link_problem" DEFAULT 'dangerous' NOT NULL;--> statement-breakpoint
ALTER TABLE "site_check" ADD COLUMN "allowed_at" timestamp;--> statement-breakpoint
-- No site was checked for adult content yet: ask again when it's next seen,
-- also for those checked in the last day.
UPDATE "site_check" SET "checked_at" = 'epoch';
