CREATE TABLE "site_check" (
	"host" text PRIMARY KEY NOT NULL,
	"dangerous" boolean NOT NULL,
	"checked_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "inbox_link" ADD COLUMN "leads_to" text;--> statement-breakpoint
ALTER TABLE "item" ADD COLUMN "leads_to" text;