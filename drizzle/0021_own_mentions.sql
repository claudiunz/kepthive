CREATE TABLE "save_mention" (
	"save_id" uuid NOT NULL,
	"mentioned_id" uuid NOT NULL,
	CONSTRAINT "save_mention_save_id_mentioned_id_pk" PRIMARY KEY("save_id","mentioned_id")
);
--> statement-breakpoint
ALTER TABLE "mention" ADD COLUMN "from_page" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "save_mention" ADD CONSTRAINT "save_mention_save_id_save_id_fk" FOREIGN KEY ("save_id") REFERENCES "public"."save"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "save_mention" ADD CONSTRAINT "save_mention_mentioned_id_item_id_fk" FOREIGN KEY ("mentioned_id") REFERENCES "public"."item"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
-- Until now, what a note mentioned was stored with what the page mentioned, and
-- nothing says which is which. So nothing here is deleted: each person keeps
-- those the AI found in their own save, and the rest wait for "from_page".
-- Compared as text, because a record that isn't valid JSON would stop this.
INSERT INTO "save_mention" ("save_id", "mentioned_id")
SELECT DISTINCT s."id", m."mentioned_id"
FROM "mention" m
JOIN "item" i ON i."id" = m."mentioned_id"
JOIN "save" s ON s."item_id" = m."item_id"
JOIN "extraction" e ON e."save_id" = s."id" AND e."kind" = 'metadata'
CROSS JOIN LATERAL (SELECT rtrim(substr(i."url", 9), '/') AS "address") a
CROSS JOIN (VALUES ('"url":"https://'), ('"url":"https://www.'), ('"url":"http://'), ('"url":"http://www.'), ('"url":"')) AS b("start")
CROSS JOIN (VALUES ('"'), ('/"')) AS c("finish")
WHERE strpos(e."content", b."start" || a."address" || c."finish") > 0
ON CONFLICT DO NOTHING;
