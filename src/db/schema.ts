import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  boolean,
  index,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { user } from "./auth-schema";
import { uuidv7 } from "./ids";
import { oauthClient } from "./oauth-schema";

export * from "./auth-schema";
export * from "./oauth-schema";

// Values are listed once here and reused for validation and the UI.
export const ITEM_TYPES = [
  "tool",
  "article",
  "paper",
  "book",
  "video",
  "post",
  "repo",
  "product",
  "place",
  "recipe",
  "course",
  "skill",
  "other",
] as const;
export const SAVE_STATUSES = ["later", "done", "kept", "dropped"] as const;
// What's wrong with a link or its site: malware or phishing, not suitable for
// people under 18, or not allowed here, which only a moderator decides.
export const LINK_PROBLEMS = ["dangerous", "adult", "banned"] as const;
export const REPORT_REASONS = ["dangerous", "adult"] as const;
export const CONTRIBUTION_KINDS = ["pick", "review", "tip", "guide"] as const;
export const EXTRACTION_KINDS = [
  "summary",
  "transcript",
  "steps",
  "metadata",
  "ocr",
] as const;
export const FOLLOW_TARGETS = ["user", "category", "collection"] as const;
// Assistants never get "full", which can use the whole API.
export const ASSISTANT_ACCESS = ["save", "read", "read_notes"] as const;
export const KEY_ACCESS = ["full", ...ASSISTANT_ACCESS] as const;
export const NOTIFY = ["instant", "daily", "off"] as const;
export const NOTIFICATION_TYPES = [
  "new_contribution",
  "new_follower",
  "category_approved",
  "category_rejected",
] as const;

export const itemType = pgEnum("item_type", ITEM_TYPES);
export const linkProblem = pgEnum("link_problem", LINK_PROBLEMS);
export const saveStatus = pgEnum("save_status", SAVE_STATUSES);
export const contributionKind = pgEnum("contribution_kind", CONTRIBUTION_KINDS);
export const contributionStatus = pgEnum("contribution_status", [
  "published",
  "hidden",
]);
export const extractionKind = pgEnum("extraction_kind", EXTRACTION_KINDS);
export const categoryStatus = pgEnum("category_status", [
  "approved",
  "pending",
  "rejected",
]);
export const visibility = pgEnum("visibility", [
  "private",
  "unlisted",
  "public",
]);
export const followTarget = pgEnum("follow_target", FOLLOW_TARGETS);
export const notify = pgEnum("notify", NOTIFY);
export const notificationType = pgEnum("notification_type", NOTIFICATION_TYPES);

// The app generates UUIDv7 ids, which sort by time. The database default is a
// fallback for raw SQL such as seeds, and works on any Postgres 13+.
const id = () =>
  uuid("id").primaryKey().default(sql`gen_random_uuid()`).$defaultFn(uuidv7);
const createdAt = () => timestamp("created_at").defaultNow().notNull();
const updatedAt = () =>
  timestamp("updated_at")
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull();
const userRef = (name: string) =>
  text(name)
    .notNull()
    .references(() => user.id, { onDelete: "cascade" });

export const category = pgTable("category", {
  id: id(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  parentId: uuid("parent_id").references((): AnyPgColumn => category.id),
  description: text("description"),
  status: categoryStatus("status").default("pending").notNull(),
  suggestedBy: text("suggested_by").references(() => user.id, {
    onDelete: "set null",
  }),
  reviewedBy: text("reviewed_by").references(() => user.id, {
    onDelete: "set null",
  }),
  reviewedAt: timestamp("reviewed_at"),
  reason: text("reason"),
  createdAt: createdAt(),
});

/** The thing itself, shared by everyone. One row per canonical URL. */
export const item = pgTable(
  "item",
  {
    id: id(),
    url: text("url").notNull().unique(),
    domain: text("domain").notNull(),
    type: itemType("type").notNull(),
    title: text("title").notNull(),
    summary: text("summary").notNull(),
    imageUrl: text("image_url"),
    // Citation details, so a project can export its references.
    authors: text("authors").array().default([]).notNull(),
    // ISO date, possibly partial: 2024, 2024-05 or 2024-05-12.
    published: text("published"),
    // Site, publisher or journal.
    publisher: text("publisher"),
    doi: text("doi"),
    // The main topic. All its topics, this one included, are in itemTopic.
    categoryId: uuid("category_id")
      .notNull()
      .references(() => category.id),
    tags: text("tags").array().default([]).notNull(),
    language: text("language"),
    // Another site it leads to that was refused, e.g. behind a short link.
    leadsTo: text("leads_to"),
    // When a moderator found this one link unsuitable for people under 18, on a
    // site that's fine otherwise.
    adultAt: timestamp("adult_at"),
    // Its page labels itself as for adults.
    labelledAdult: boolean("labelled_adult").default(false).notNull(),
    // When this instance described it. Empty while it's a placeholder for a
    // link another instance shared or synced, waiting for its own description.
    describedAt: timestamp("described_at").defaultNow(),
    // The last try at describing a placeholder, so retries are spaced out.
    describeTriedAt: timestamp("describe_tried_at"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index().on(t.categoryId, t.createdAt),
    // Placeholders waiting for a description, oldest try first.
    index().on(t.describeTriedAt).where(sql`${t.describedAt} is null`),
  ],
);

/**
 * Whether a site was reported for malware or phishing, or is for adults, when
 * last checked, and what a moderator decided. One row per site, so it covers
 * every draft, save and share on it.
 */
export const siteCheck = pgTable("site_check", {
  host: text("host").primaryKey(),
  dangerous: boolean("dangerous").notNull(),
  adult: boolean("adult").default(false).notNull(),
  checkedAt: timestamp("checked_at").defaultNow().notNull(),
  // Set by a moderator, and kept whatever the checks say. It covers everything
  // under the site too, such as old.example.com.
  blockedAt: timestamp("blocked_at"),
  blockedBy: text("blocked_by").references(() => user.id, {
    onDelete: "set null",
  }),
  blockedFor: linkProblem("blocked_for").default("dangerous").notNull(),
  // When a moderator said it isn't for adults, whatever the checks say.
  allowedAt: timestamp("allowed_at"),
});

/** What an item is about: up to 3 categories, so it shows in each. */
export const itemTopic = pgTable(
  "item_topic",
  {
    itemId: uuid("item_id")
      .notNull()
      .references(() => item.id, { onDelete: "cascade" }),
    categoryId: uuid("category_id")
      .notNull()
      .references(() => category.id, { onDelete: "cascade" }),
  },
  (t) => [
    primaryKey({ columns: [t.itemId, t.categoryId] }),
    index().on(t.categoryId),
  ],
);

/** A post or page that points to other items, e.g. a reel about a tool. */
export const mention = pgTable(
  "mention",
  {
    itemId: uuid("item_id")
      .notNull()
      .references(() => item.id, { onDelete: "cascade" }),
    mentionedId: uuid("mentioned_id")
      .notNull()
      .references(() => item.id, { onDelete: "cascade" }),
    // Whether it came from the page alone, so the hub can show it to everyone.
    fromPage: boolean("from_page").default(false).notNull(),
  },
  (t) => [primaryKey({ columns: [t.itemId, t.mentionedId] })],
);

/** A private workspace, e.g. research for a paper. Each save is in one or none. */
export const project = pgTable(
  "project",
  {
    id: id(),
    userId: userRef("user_id"),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
    description: text("description"),
    // How the AI should summarise saves in this project, on top of yours.
    instructions: text("instructions"),
    archivedAt: timestamp("archived_at"),
    syncedAt: timestamp("synced_at"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex().on(t.userId, t.slug)],
);

/** A user's private copy of an item. */
export const save = pgTable(
  "save",
  {
    id: id(),
    userId: userRef("user_id"),
    itemId: uuid("item_id")
      .notNull()
      .references(() => item.id, { onDelete: "cascade" }),
    // Empty means the general library.
    projectId: uuid("project_id").references(() => project.id, {
      onDelete: "set null",
    }),
    status: saveStatus("status").default("later").notNull(),
    // What it's called for you, from your own words or file, when its page
    // doesn't say. Items are shared, so it never goes there.
    title: text("title"),
    note: text("note"),
    tags: text("tags").array().default([]).notNull(),
    sourceUrl: text("source_url"),
    remindAt: timestamp("remind_at"),
    // When it was last sent to the hub (see syncTarget).
    syncedAt: timestamp("synced_at"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex().on(t.userId, t.itemId),
    index().on(t.projectId),
    index().on(t.sourceUrl),
  ],
);

/**
 * A link or note dropped in Drafts, to move to the library or dismiss later.
 * It's kept apart from saves so that nothing is read, described or shared until
 * you move it. The table still has the name it had when Drafts was the Inbox.
 */
export const draft = pgTable(
  "inbox_link",
  {
    id: id(),
    userId: userRef("user_id"),
    // As you dropped it: some sites only answer on "www.". Empty for a note.
    link: text("link"),
    // Its canonical form, so the same link waits only once.
    url: text("url"),
    title: text("title"),
    note: text("note"),
    // Another site it leads to that was dangerous, as on an item.
    leadsTo: text("leads_to"),
    syncedAt: timestamp("synced_at"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex().on(t.userId, t.url)],
);

/**
 * Something worth keeping that has no link. Items are shared by everyone, so a
 * note isn't one: it's only ever yours.
 */
export const note = pgTable(
  "note",
  {
    id: id(),
    userId: userRef("user_id"),
    // Empty means the general library.
    projectId: uuid("project_id").references(() => project.id, {
      onDelete: "set null",
    }),
    title: text("title").notNull(),
    body: text("body").notNull(),
    syncedAt: timestamp("synced_at"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index().on(t.userId, t.createdAt), index().on(t.projectId)],
);

/** Details pulled from a source by the built-in AI or another tool. */
export const extraction = pgTable(
  "extraction",
  {
    id: id(),
    saveId: uuid("save_id")
      .notNull()
      .references(() => save.id, { onDelete: "cascade" }),
    kind: extractionKind("kind").notNull(),
    content: text("content").notNull(),
    extractor: text("extractor").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.saveId)],
);

/** What someone's own words about a save mention. Only they see it. */
export const saveMention = pgTable(
  "save_mention",
  {
    saveId: uuid("save_id")
      .notNull()
      .references(() => save.id, { onDelete: "cascade" }),
    mentionedId: uuid("mentioned_id")
      .notNull()
      .references(() => item.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.saveId, t.mentionedId] })],
);

/** What a user shares publicly about an item. */
export const contribution = pgTable(
  "contribution",
  {
    id: id(),
    userId: userRef("user_id"),
    itemId: uuid("item_id")
      .notNull()
      .references(() => item.id, { onDelete: "cascade" }),
    kind: contributionKind("kind").notNull(),
    rating: smallint("rating"),
    body: text("body"),
    // Topic slugs the sharer suggested for the item: their vote on its topics.
    topics: text("topics").array().default([]).notNull(),
    status: contributionStatus("status").default("published").notNull(),
    hubId: text("hub_id"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    // One pick and one review per user per item; tips and guides are unlimited.
    uniqueIndex()
      .on(t.userId, t.itemId, t.kind)
      .where(sql`${t.kind} in ('pick', 'review')`),
    index().on(t.itemId),
    index().on(t.userId, t.createdAt),
  ],
);

/**
 * A link someone reported as dangerous, or as not suitable for people under 18.
 * It only changes what they see, until a moderator blocks the link or its site. Private saves are never shown to moderators.
 */
export const report = pgTable(
  "report",
  {
    userId: userRef("user_id"),
    itemId: uuid("item_id")
      .notNull()
      .references(() => item.id, { onDelete: "cascade" }),
    reason: linkProblem("reason")
      .$type<ReportReason>()
      .default("dangerous")
      .notNull(),
    // When a moderator dismissed it, or blocked the link or its site.
    reviewedAt: timestamp("reviewed_at"),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.itemId] }), index().on(t.itemId)],
);

/** "This helped me" on a contribution. */
export const vote = pgTable(
  "vote",
  {
    userId: userRef("user_id"),
    contributionId: uuid("contribution_id")
      .notNull()
      .references(() => contribution.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.contributionId] })],
);

export const collection = pgTable("collection", {
  id: id(),
  userId: userRef("user_id"),
  name: text("name").notNull(),
  description: text("description"),
  visibility: visibility("visibility").default("private").notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const collectionItem = pgTable(
  "collection_item",
  {
    collectionId: uuid("collection_id")
      .notNull()
      .references(() => collection.id, { onDelete: "cascade" }),
    itemId: uuid("item_id")
      .notNull()
      .references(() => item.id, { onDelete: "cascade" }),
    position: integer("position").default(0).notNull(),
    note: text("note"),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.collectionId, t.itemId] })],
);

export const follow = pgTable(
  "follow",
  {
    userId: userRef("user_id"),
    targetType: followTarget("target_type").notNull(),
    // A user id, category id or collection id, depending on targetType.
    targetId: text("target_id").notNull(),
    notify: notify("notify").default("daily").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.targetType, t.targetId] }),
    index().on(t.targetType, t.targetId),
  ],
);

export const notification = pgTable(
  "notification",
  {
    id: id(),
    userId: userRef("user_id"),
    type: notificationType("type").notNull(),
    actorId: text("actor_id").references(() => user.id, {
      onDelete: "cascade",
    }),
    itemId: uuid("item_id").references(() => item.id, { onDelete: "cascade" }),
    categoryId: uuid("category_id").references(() => category.id, {
      onDelete: "cascade",
    }),
    readAt: timestamp("read_at"),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.userId, t.createdAt)],
);

export type Item = typeof item.$inferSelect;
export type Category = typeof category.$inferSelect;
export type Project = typeof project.$inferSelect;
export type ItemType = (typeof ITEM_TYPES)[number];
export type LinkProblem = (typeof LINK_PROBLEMS)[number];
export type ReportReason = (typeof REPORT_REASONS)[number];
export type SaveStatus = (typeof SAVE_STATUSES)[number];
export type ContributionKind = (typeof CONTRIBUTION_KINDS)[number];
export type KeyAccess = (typeof KEY_ACCESS)[number];
export type AssistantAccess = (typeof ASSISTANT_ACCESS)[number];
export type FollowTarget = (typeof FOLLOW_TARGETS)[number];

/** A key for the API, e.g. for share shortcuts and scripts. Only its hash is stored. */
export const apiKey = pgTable(
  "api_key",
  {
    id: id(),
    userId: userRef("user_id"),
    name: text("name").notNull(),
    // The first characters, so you can tell your keys apart.
    start: text("start").notNull(),
    hash: text("hash").notNull().unique(),
    // For AI assistants: "save" only adds links and notes, "read" also reads the
    // library without your notes, and "read_notes" reads those too. "full" can
    // use the whole API as you.
    access: text("access", { enum: KEY_ACCESS }).default("full").notNull(),
    lastUsedAt: timestamp("last_used_at"),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.userId)],
);

/**
 * An assistant someone connected by signing in. It works like an API key: what
 * it can do is looked up here on each request, so a change, or disconnecting it,
 * takes effect at once whatever tokens it holds.
 */
export const assistant = pgTable(
  "assistant",
  {
    userId: userRef("user_id"),
    clientId: text("client_id")
      .notNull()
      .references(() => oauthClient.clientId, { onDelete: "cascade" }),
    access: text("access", { enum: ASSISTANT_ACCESS }).notNull(),
    // The app's address they approved, to show in settings.
    redirectUri: text("redirect_uri").notNull(),
    lastUsedAt: timestamp("last_used_at"),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.clientId] }),
    index().on(t.clientId),
  ],
);

/**
 * Your account on the hub, to sync your library with. The key is an API
 * key from the hub, kept as is because it must be sent.
 */
export const syncTarget = pgTable("sync_target", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  url: text("url").notNull(),
  key: text("key").notNull(),
  // Who the key belongs to there, to show in settings.
  username: text("username"),
  // Up to when, by the hub's clock, its changes were fetched.
  receivedAt: timestamp("received_at"),
  createdAt: createdAt(),
});

/**
 * What each account did that costs the instance, to enforce limits: shares,
 * new links to describe, private summaries and synced saves. Kept two days.
 */
export const usage = pgTable(
  "usage",
  {
    id: id(),
    userId: userRef("user_id"),
    action: text("action").notNull(),
    amount: integer("amount").default(1).notNull(),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.userId, t.action, t.createdAt), index().on(t.createdAt)],
);

/**
 * Every call to the AI: who it was for, and the tokens it used, to know what
 * the AI really costs. Not what it was about. It outlives the account, so
 * the site's total stays right.
 */
export const aiUsage = pgTable(
  "ai_usage",
  {
    id: id(),
    userId: text("user_id").references(() => user.id, { onDelete: "set null" }),
    task: text("task").notNull(),
    model: text("model").notNull(),
    // Empty until the call is over.
    inputTokens: integer("input_tokens"),
    outputTokens: integer("output_tokens"),
    // Its cost in millionths of a dollar, at the prices set at the time. Until the
    // call is over, the most it could be. Empty without prices.
    micros: integer("micros"),
    // What it took from the account's paid month, also in millionths of a dollar.
    // Until the call is over, the most it could. Nothing when they don't pay.
    charged: integer("charged").default(0).notNull(),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.userId, t.createdAt), index().on(t.createdAt)],
);

/**
 * A month of AI someone paid for, from the day it starts. What's left is this,
 * less what their calls were charged since. It outlives the account, as a record
 * of payments.
 */
export const aiMonth = pgTable(
  "ai_month",
  {
    id: id(),
    userId: text("user_id").references(() => user.id, { onDelete: "set null" }),
    // What paid for it, such as an invoice's id, so it's never given twice.
    reference: text("reference").notNull().unique(),
    // The AI it includes, in millionths of a dollar.
    micros: integer("micros").notNull(),
    startsAt: timestamp("starts_at").notNull(),
    endsAt: timestamp("ends_at").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.userId, t.startsAt)],
);
