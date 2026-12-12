# Data model

Status: **implemented** in `src/db/schema.ts`. Not built yet: collections UI,
daily digest email, project suggestions, mute and block, attachments,
reports, and hub keys.

Kepthive saves anything: posts, reels, pages, tools, videos, recipes, places.
The model separates three things that are easy to mix up:

1. **What the thing is**, shared by everyone: the `item`.
2. **What you keep about it**, private to you: your `save` and notes.
3. **What you share about it**, public: your `contributions`.

On top of that, people can **follow** each other's hives and categories, and
get a **feed** of what's new.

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
follow (user → user / category / collection) ── feed · notification
category (approved · pending suggestion)
```

## Tables

### `item`: the thing itself (shared)

| Field          | Notes                                                        |
| -------------- | ------------------------------------------------------------ |
| `id`           | UUIDv7: sortable by time, safe to sync between instances     |
| `url`          | Canonical URL, unique. Tracking params (`utm_*`, `fbclid`) removed |
| `type`         | `tool`, `article`, `paper`, `book`, `video`, `post`, `repo`, `product`, `place`, `recipe`, `course`, `other` |
| `title`        |                                                              |
| `summary`      | Short, neutral description                                   |
| `image_url`    | Preview image                                                |
| `authors`      | Creators in order, as written. Empty if not stated           |
| `published`    | ISO date, possibly partial: `2024`, `2024-05`, `2024-05-12`  |
| `publisher`    | Site, publisher or journal                                   |
| `doi`          | For papers, lowercase, e.g. `10.1234/abc`                    |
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
| `project_id` | The project it's in, or empty for the general library        |
| `status`     | `later` → `done` → `kept` / `dropped`                       |
| `note`       | Private note, markdown                                      |
| `tags`       | Your own tags                                               |
| `source_url` | Where you found it, if different from the item              |
| `remind_at`  | Optional reminder                                           |

### `project`: a private workspace

Research for a paper, a trip, a renovation. Each save is in **one project or
none** (the general library), and can be moved later. A thing relevant to two
projects uses a tag for the overlap. Projects are always private: sharing stays
in contributions, so research can't leak by accident.

| Field         | Notes                                                 |
| ------------- | ----------------------------------------------------- |
| `name`, `slug` | Slug is unique per user, used in URLs and the API    |
| `description` | Optional                                              |
| `archived_at` | Hidden from the switcher but kept                     |

Deleting a project moves its saves back to the general library.

**Academic use.** Items keep citation details (`authors`, `published`,
`publisher`, `doi`, `type`), and a save's `created_at` is the access date for
web sources. That's enough to export a project's references as BibTeX, RIS or
CSL-JSON (Zotero, Mendeley, EndNote, Word, LaTeX) later, without changing the
model.

### `suggestion`: more resources for a project (planned)

"Find more" in a project suggests resources you haven't saved, based on what's
already there. It runs only when you ask, or weekly into your digest, and uses
your own AI key, so you see what it costs.

**What it uses.** The project's name and description (the research question),
its items' titles, summaries, authors, tags and DOIs, and your statuses as
feedback: `kept` shows what's useful, `dropped` what to avoid. Private notes
are sent to the AI provider only if you opt in.

**Sources, most reliable first:**

1. **Kepthive, no AI needed.** Items in the same subcategories and tags, things
   your saved posts mention, and "people who kept this also kept" from public
   picks. Cheap, and every link is real.
2. **Academic APIs.** With the DOIs you saved, [OpenAlex][openalex],
   [Semantic Scholar][s2] and [Crossref][crossref] (all free) find papers that
   cite yours and papers yours cite. The AI only ranks them and explains why,
   so it can't invent references.
3. **Web research.** The AI searches with your provider's search tool. Every
   suggested link must load and match before it's shown.

| Field          | Notes                                                     |
| -------------- | --------------------------------------------------------- |
| `project_id`   | The project it's for                                      |
| `item_id`      | The suggested item, created like any other item           |
| `reason`       | Why it's relevant, e.g. "cited by 3 papers you saved"     |
| `source`       | `kepthive`, `openalex`, `semantic_scholar`, `crossref`, `web` |
| `status`       | `new` → `saved` / `dismissed`                             |
| `created_at`   |                                                           |

Unique per project and item. Something already saved anywhere in your library
is never suggested, and a dismissed suggestion never comes back and steers the
next run. `pgvector` embeddings later add "similar to what's in this project".

Together with the reference export, a project covers the whole loop for a
paper: research a topic, collect sources, export the references.

[openalex]: https://openalex.org
[s2]: https://www.semanticscholar.org/product/api
[crossref]: https://www.crossref.org/documentation/retrieve-metadata/rest-api/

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
| `kind`       | `pick`, `review` (one each per user per item), `tip`, `guide` |
| `rating`     | 1–5, reviews only                                           |
| `body`       | Markdown. A guide can be step-by-step instructions          |
| `status`     | `published`, `hidden` (by moderation)                       |
| `hub_id`     | ID on kepthive.com when published from another instance     |

A **pick** is "I kept this", shared to your public hive, with an optional
one-line note. It's what your followers see. Saving something never makes it
public by itself: you choose to share a pick, a review, a tip or a guide.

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

### `category`

| Field          | Notes                                                    |
| -------------- | -------------------------------------------------------- |
| `slug`         | e.g. `tech/ai-tools`. Never changes once approved        |
| `name`         | Display name, can be renamed                             |
| `parent_id`    | Empty for top-level categories                           |
| `status`       | `approved`, `pending`, `rejected`                        |
| `suggested_by` | User who suggested it                                    |
| `reviewed_by`, `reviewed_at`, `reason` | Admin decision, with a short reason |

The starting list below is seeded by a migration.

**Suggesting a category.** Anyone can suggest a new category or subcategory,
with a short description and a few example links. It's `pending` and only
visible to the suggester and admins. Meanwhile, their items use the closest
approved category. When an admin approves it, it becomes public and the
example items move into it. Admins can also merge, rename or retire
categories; retired ones point to a replacement.

**Roles.** `user.role` is `user`, `moderator` (reviews reports and category
suggestions) or `admin` (everything, including roles).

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

## Following and feeds

### `follow`

| Field          | Notes                                                       |
| -------------- | ----------------------------------------------------------- |
| `user_id`      | The follower                                                |
| `target_type`  | `user` (their hive), `category`, `collection`               |
| `target_id`    |                                                             |
| `notify`       | `instant`, `daily` or `off`. Default `daily`                |

- **Follow a hive**: see everything that person shares publicly (picks,
  reviews, tips, guides). Useful for experts in an area.
- **Follow a category**: a news feed for that category or subcategory, e.g.
  everything new in `tech/ai-tools`, without having to search again.
- **Follow a collection**: get new items added to someone's public collection.

### Feeds

| Feed                  | What it shows                                               |
| --------------------- | ----------------------------------------------------------- |
| **Following**         | New public contributions from hives, categories and collections you follow, newest first |
| **Category news**     | Public, per category and subcategory: newest and most-kept items, ranked by picks and "this helped" votes |
| **Daily digest**      | One email or push a day with what's new in your Following feed |

Feeds are queries over `contribution` and `item`, not a separate table, so
there's nothing to keep in sync. If that gets slow, add a cached feed table
later.

**Featured hives.** Moderators can run official hives per category (for example
"Kepthive Tech"), hand-picked or filled from trusted RSS sources, so every
category has a useful news feed from day one.

### `notification`

`user_id`, `type` (`new_pick`, `new_follower`, `category_approved`,
`reply`…), `actor_id`, `item_id`, `read_at`, `created_at`.

Created only for `instant` follows and direct events. Daily digests are built
from the feed when they're sent.

### Privacy and safety

- Only what you share publicly appears in feeds. Private saves and notes never
  do.
- You can **mute** a hive (stop seeing it) or **block** a user (they can't
  follow you or see your hive). Follower counts are public; follower lists
  are visible only to you.
- Across instances: you follow people on kepthive.com. A self-hosted instance
  shows your hub feed through your hub key.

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
