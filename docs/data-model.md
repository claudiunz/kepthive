# Data model (proposal)

Status: **proposal for review**. The current schema (`tool` + `save`) will be
migrated to this once agreed.

Kepthive saves anything: posts, reels, pages, tools, videos, recipes, places.
The model separates three things that are easy to mix up:

1. **What the thing is**, shared by everyone: the `item`.
2. **What you keep about it**, private to you: your `save` and notes.
3. **What you share about it**, public: your `contributions`.

Private and public data live in **different tables**, so a query for public
content can't leak a private note by mistake.

## Overview

```
                ┌──────────────┐
                │    item      │  canonical thing, shared
                │ (url, type,  │
                │  category)   │
                └──┬───────┬───┘
         ┌─────────┘       └──────────┐
┌────────┴────────┐          ┌────────┴──────────┐
│      save       │ private  │   contribution    │ public
│ user · status   │          │ review · tip ·    │
│ note · tags     │          │ guide · rating    │
│ source          │          └────────┬──────────┘
└────────┬────────┘                   │
┌────────┴────────┐          ┌────────┴──────────┐
│   extraction    │          │       vote        │
│ summary, steps, │          │ "this helped"     │
│ transcript ...  │          └───────────────────┘
└─────────────────┘
collection ── collection_item ── item
```

## Tables

### `item`: the thing itself (shared)

| Field          | Notes                                                        |
| -------------- | ------------------------------------------------------------ |
| `id`           | UUIDv7: sortable by time, safe to sync between instances     |
| `url`          | Canonical URL, unique. Tracking params (`utm_*`, `fbclid`) removed |
| `type`         | `tool`, `article`, `video`, `post`, `repo`, `product`, `place`, `recipe`, `course`, `other` |
| `title`        |                                                              |
| `summary`      | Short, neutral description                                   |
| `image_url`    | Preview image                                                |
| `author`       | Creator of the content, if known                             |
| `category`     | One curated subcategory slug, e.g. `tech/ai-tools` (see below) |
| `tags`         | Free tags, lowercase, e.g. `{video-editing, free}`           |
| `language`     | e.g. `en`                                                    |
| `mentions`     | Items this one points to (see below)                         |

**Posts about other things.** A reel saying "try this tool" is one item (the
reel, `type=post`) that **mentions** another (the tool, `type=tool`). Saving the
reel offers to save the tool too. This keeps the source and the thing it's
about, and lets five reels lead to one tool page.

### `save`: your copy (private)

| Field        | Notes                                                       |
| ------------ | ----------------------------------------------------------- |
| `user_id`, `item_id` | One save per user per item                          |
| `status`     | `later` → `done` → `kept` / `dropped`                       |
| `note`       | Private note, markdown                                      |
| `tags`       | Your own tags                                               |
| `source_url` | Where you found it, if different from the item              |
| `remind_at`  | Optional reminder                                           |

### `extraction`: details from a source (private by default)

Output from any extractor: the built-in AI, an external agent (e.g. Muse
summarising a reel), or an import.

| Field        | Notes                                                     |
| ------------ | --------------------------------------------------------- |
| `save_id`    | Belongs to your save                                      |
| `kind`       | `summary`, `transcript`, `steps`, `metadata`, `ocr`       |
| `content`    | Text or JSON                                              |
| `extractor`  | Who made it, e.g. `kepthive-ai/claude-haiku-5-5`, `muse`  |
| `created_at` | Several extractions per save are fine; newest wins in the UI |

Recording the extractor keeps AI-generated content labelled, and lets better
extractors re-run later.

### `contribution`: what you share (public)

| Field        | Notes                                                       |
| ------------ | ----------------------------------------------------------- |
| `user_id`, `item_id` |                                                     |
| `kind`       | `review` (one per user per item), `tip`, `guide`            |
| `rating`     | 1–5, reviews only                                           |
| `body`       | Markdown. A guide can be step-by-step instructions          |
| `status`     | `published`, `hidden` (by moderation)                       |
| `hub_id`     | ID on kepthive.com when published from another instance     |

### `vote`: "this helped me"

`user_id`, `contribution_id`. Ranks reviews, tips and guides, and is the signal
the future AI guide uses to recommend "the best community-reviewed" option.

### `collection` and `collection_item`

Folders you can keep `private`, share by link (`unlisted`) or make `public`.
Items keep an order and an optional note per entry.

### Also needed

- **`attachment`**: screenshots and media, kept in object storage (R2, S3 or
  local disk), private to the save.
- **`report`**: flag a contribution or item for moderation.
- **Hub keys**: per-user API keys for publishing (Better Auth plugin).
- **Search**: Postgres full-text search first; `pgvector` embeddings later for
  "similar items" and the AI guide.

## Categories

Two levels: about 15 broad categories, each with a handful of subcategories.
Small enough to browse, broad enough for most things. **Type** (tool, video,
recipe…) and **tags** are separate filters, so the tree stays small.

Categories are a list in code (`src/lib/categories.ts`), not a database enum,
so they can grow with a pull request. Slugs never change once used; names can.

| Category              | Subcategories                                                     |
| --------------------- | ----------------------------------------------------------------- |
| Tech & AI             | AI tools, software, development, gadgets, security                |
| Work & productivity   | productivity, career, remote work, templates                      |
| Business & marketing  | marketing, sales, startups, ecommerce, social media               |
| Design & creative     | design, photo & video, music & audio, writing, crafts             |
| Learning              | courses, languages, science, history, how-to                      |
| Money                 | personal finance, investing, saving & deals                       |
| Health & fitness      | fitness, nutrition, mental health, sleep                          |
| Food & drink          | recipes, restaurants, drinks                                      |
| Home & garden         | DIY, decor, gardening, cleaning & organising                      |
| Travel & places       | destinations, travel tips, outdoors, local spots                  |
| Family & relationships| parenting, kids, relationships, pets                              |
| Style & beauty        | fashion, beauty, self-care                                        |
| Entertainment         | movies & TV, books, games, podcasts, humour                       |
| Shopping              | products, gift ideas, reviews                                     |
| News & ideas          | news, opinion, inspiration                                        |

Slugs look like `tech/ai-tools`, `food/recipes`. The AI picks one when saving,
and you can change it.

## Things to keep in mind

- **Copyright**: public pages show the summary, contributions and a link, never
  a copy of someone else's post, video or screenshot.
- **Privacy**: account export and deletion from day one (GDPR). Deleting an
  account removes saves, notes and attachments; contributions are removed or
  anonymised, as the user chooses.
- **Duplicates**: canonical URLs, plus a merge tool for moderators when two
  URLs are the same thing.
- **Link rot**: keep the title, summary and image even if the page disappears.
- **Sync**: UUIDv7 IDs and `updated_at` on every table, so instances and
  devices can sync later.
