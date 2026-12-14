-- Mentions the AI left unnamed: name them after their site.
UPDATE "item" SET "title" = "domain" WHERE btrim("title") = '';
