import {
  boolean,
  index,
  pgEnum,
  pgTable,
  smallint,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { user } from "./auth-schema";

export * from "./auth-schema";

export const CATEGORIES = [
  "coding",
  "marketing",
  "design",
  "writing",
  "video",
  "audio",
  "productivity",
  "research",
  "other",
] as const;

export const PRICING = ["free", "freemium", "paid", "unknown"] as const;

export const STATUSES = ["to_try", "tried", "kept", "dropped"] as const;

export const categoryEnum = pgEnum("category", CATEGORIES);
export const pricingEnum = pgEnum("pricing", PRICING);
export const statusEnum = pgEnum("save_status", STATUSES);

/** One row per real-world tool, shared by everyone who saves it. */
export const tool = pgTable("tool", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  // Normalised hostname, e.g. "cursor.com". Detects duplicates and is the
  // tool's public URL: /tools/cursor.com
  domain: text("domain").notNull().unique(),
  url: text("url").notNull(),
  summary: text("summary").notNull(),
  category: categoryEnum("category").notNull(),
  pricing: pricingEnum("pricing").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

/** A user's saved tool. When public, it doubles as their review. */
export const save = pgTable(
  "save",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    toolId: uuid("tool_id")
      .notNull()
      .references(() => tool.id, { onDelete: "cascade" }),
    status: statusEnum("status").default("to_try").notNull(),
    rating: smallint("rating"),
    note: text("note"),
    // Where the user found it, e.g. a Facebook post or reel.
    sourceUrl: text("source_url"),
    isPublic: boolean("is_public").default(false).notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (t) => [unique().on(t.userId, t.toolId), index().on(t.toolId)],
);

export type Tool = typeof tool.$inferSelect;
export type Save = typeof save.$inferSelect;
export type Status = (typeof STATUSES)[number];
