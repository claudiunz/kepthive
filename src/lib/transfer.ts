import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  extraction,
  ITEM_TYPES,
  item,
  project,
  SAVE_STATUSES,
  save,
} from "@/db/schema";
import { approvedCategories, resolveTopics, setItemTopics } from "./categories";
import { describeLater, itemForLink } from "./describing";
import { use } from "./limits";
import type { listSaves } from "./saves";
import { isHub } from "./sync";
import { canonicalUrl, doiOf, domainOf } from "./urls";
import { parseTags, slugify, UserError } from "./utils";

// A save or an item as it moves between instances: by sync, and file export
// and import. It carries what was already found, so a private copy needn't
// read or describe it again. The hub ignores the description and describes
// public items itself (see describing.ts).

const text = (max: number) => z.string().trim().max(max);

export const itemSchema = z.object({
  url: text(2000),
  // Optional: a link alone is described where it arrives.
  type: z.enum(ITEM_TYPES).default("other"),
  title: text(200).default(""),
  summary: text(500).default(""),
  imageUrl: text(2000).nullish(),
  authors: z.array(text(200)).max(50).default([]),
  published: z
    .string()
    .regex(/^\d{4}(-\d{2}){0,2}$/)
    .nullish(),
  publisher: text(200).nullish(),
  doi: text(200).nullish(),
  // The main topic, for instances that only know one category per item.
  category: text(100).default("other"),
  topics: z.array(text(100)).max(3).default([]),
  tags: z.array(text(50)).max(10).default([]),
});

export const recordSchema = itemSchema.extend({
  save: z.object({
    status: z.enum(SAVE_STATUSES),
    note: text(2000).nullish(),
    tags: z.array(text(50)).max(10).default([]),
  }),
  project: z.object({ name: text(80).min(1) }).nullish(),
  privateSummary: text(2000).nullish(),
});

export type ItemRecord = z.infer<typeof itemSchema>;
export type SaveRecord = z.infer<typeof recordSchema>;
export const MAX_RECORDS = 100;

type Row = Awaited<ReturnType<typeof listSaves>>[number];
type Categories = Awaited<ReturnType<typeof approvedCategories>>;

/** An item as a record, with its topic slugs, the main one first. */
export function toItemRecord(
  i: typeof item.$inferSelect,
  topics: string[],
): ItemRecord {
  return {
    url: i.url,
    type: i.type,
    title: i.title,
    summary: i.summary,
    imageUrl: i.imageUrl,
    authors: i.authors,
    published: i.published,
    publisher: i.publisher,
    doi: i.doi,
    category: topics[0] ?? "other",
    topics,
    tags: i.tags,
  };
}

export function toRecord({
  item: i,
  topics,
  save: s,
  project: p,
  summary,
}: Row): SaveRecord {
  return {
    ...toItemRecord(
      i,
      topics.map((t) => t.slug),
    ),
    save: { status: s.status, note: s.note, tags: s.tags },
    project: p ? { name: p.name } : null,
    privateSummary: summary,
  };
}

export async function projectFor(userId: string, name: string) {
  const slug = slugify(name);
  if (!slug) return null;
  await db.insert(project).values({ userId, slug, name }).onConflictDoNothing();
  const [found] = await db
    .select({ id: project.id })
    .from(project)
    .where(and(eq(project.userId, userId), eq(project.slug, slug)));
  return found?.id ?? null;
}

/**
 * The id of the item for a record's URL. On the hub, or without a title, a
 * new item is a placeholder this instance describes itself (waiting: true).
 * Elsewhere it's created from the record. An item that's already known here
 * keeps its own description.
 */
export async function itemFromRecord(
  record: ItemRecord,
  cats: Categories,
  userId?: string,
): Promise<{ id: string; url: string; waiting: boolean }> {
  if (isHub() || !record.title) return itemForLink(record.url, userId);
  const url = canonicalUrl(record.url);
  if (!url) throw new UserError("Not a web link.");

  const topics = resolveTopics(
    record.topics.length ? record.topics : [record.category],
    cats,
  );
  const [created] = await db
    .insert(item)
    .values({
      url,
      domain: domainOf(url),
      type: record.type,
      title: record.title,
      summary: record.summary,
      imageUrl: record.imageUrl?.startsWith("https://")
        ? record.imageUrl
        : null,
      authors: record.authors,
      published: record.published,
      publisher: record.publisher,
      doi: doiOf(record.doi ?? "") ?? doiOf(url),
      categoryId: topics[0],
      tags: parseTags(record.tags.join(",")).slice(0, 5),
    })
    .onConflictDoNothing({ target: item.url })
    .returning({ id: item.id });
  if (created) await setItemTopics(created.id, topics);
  const [found] = await db
    .select({ id: item.id })
    .from(item)
    .where(eq(item.url, url));
  if (!found) throw new Error(`Item for ${url} is missing`);
  return { id: found.id, url, waiting: false };
}

/** Adds or updates a save from a record. */
export async function importRecord(
  userId: string,
  record: SaveRecord,
  cats: Categories,
) {
  const found = await itemFromRecord(record, cats, userId);
  const fieldsToSet = {
    status: record.save.status,
    note: record.save.note || null,
    tags: parseTags(record.save.tags.join(",")),
    projectId: record.project
      ? await projectFor(userId, record.project.name)
      : null,
  };
  const [kept] = await db
    .insert(save)
    .values({ userId, itemId: found.id, ...fieldsToSet })
    .onConflictDoUpdate({
      target: [save.userId, save.itemId],
      set: fieldsToSet,
    })
    .returning({ id: save.id });

  const summary = record.privateSummary?.trim();
  if (summary) {
    const [latest] = await db
      .select({ content: extraction.content })
      .from(extraction)
      .where(
        and(eq(extraction.saveId, kept.id), eq(extraction.kind, "summary")),
      )
      .orderBy(desc(extraction.createdAt))
      .limit(1);
    if (latest?.content !== summary) {
      await db.insert(extraction).values({
        saveId: kept.id,
        kind: "summary",
        content: summary,
        extractor: "kepthive/import",
      });
    }
  }
  return found;
}

/** Imports records one by one and reports how each went. */
export async function importRecords(userId: string, input: unknown) {
  const list = z.array(z.unknown()).max(MAX_RECORDS).safeParse(input);
  if (!list.success)
    throw new UserError(`Send up to ${MAX_RECORDS} saves at a time.`);
  await use(userId, "sync", list.data.length);

  const cats = await approvedCategories();
  const results = [];
  let waiting = false;
  for (const raw of list.data) {
    const parsed = recordSchema.safeParse(raw);
    if (!parsed.success) {
      results.push({ ok: false as const, error: "Invalid save." });
      continue;
    }
    try {
      const found = await importRecord(userId, parsed.data, cats);
      waiting ||= found.waiting;
      results.push({ ok: true as const, url: found.url });
    } catch (error) {
      results.push({
        ok: false as const,
        error:
          error instanceof UserError ? error.message : "Couldn't import it.",
      });
      if (!(error instanceof UserError)) console.error(error);
    }
  }
  if (waiting) describeLater();
  return results;
}
