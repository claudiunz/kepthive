import { and, desc, eq, inArray, isNull, lt, or, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  draft,
  extraction,
  ITEM_TYPES,
  item,
  itemTopic,
  note,
  project,
  SAVE_STATUSES,
  save,
} from "@/db/schema";
import { approvedCategories, resolveTopics, setItemTopics } from "./categories";
import { describeLater, itemForLink } from "./describing";
import { checkRoom, listDrafts } from "./drafts";
import { use } from "./limits";
import { listNotes, MAX_NOTE } from "./notes";
import { listSaves } from "./saves";
import { refusalOf, UncheckedSite, vetLinks } from "./sites";
import { isHub } from "./sync";
import { canonicalUrl, doiOf, domainOf, withScheme } from "./urls";
import { parseTags, slugify, UserError } from "./utils";

// Your library as it moves between instances, one entry per project, save, note
// or draft. A save carries what was already found, so a private copy needn't
// read or describe it again. The hub ignores the description and describes
// public items itself (see describing.ts).

const text = (max: number) => z.string().trim().max(max);

// A clock that runs ahead can't make its version win forever.
const time = z.iso
  .datetime()
  .transform((iso) => new Date(Math.min(Date.parse(iso), Date.now())));

// Notes grow when details are added to them, so allow more than a form does.
const longText = text(20_000);
const inProject = z.object({ name: text(500).min(1) }).nullish();

export const itemSchema = z.object({
  url: text(2000),
  // Optional: a link alone is described where it arrives.
  type: z.enum(ITEM_TYPES).default("other"),
  title: text(200).default(""),
  summary: text(500).default(""),
  // An odd detail from a page is left out, rather than refusing the save.
  imageUrl: text(2000).nullish().catch(null),
  authors: z.array(text(200)).max(50).default([]).catch([]),
  published: z
    .string()
    .regex(/^\d{4}(-\d{2}){0,2}$/)
    .nullish()
    .catch(null),
  publisher: text(200).nullish().catch(null),
  doi: text(200).nullish().catch(null),
  // The main topic, for instances that only know one category per item.
  category: text(100).default("other"),
  topics: z.array(text(100)).max(3).default([]),
  tags: z.array(text(50)).max(10).default([]).catch([]),
});

export const recordSchema = itemSchema.extend({
  save: z.object({
    status: z.enum(SAVE_STATUSES),
    // What you call it, while the item is a placeholder.
    title: text(200).nullish(),
    note: longText.nullish(),
    tags: z.array(text(500)).max(10).default([]),
    sourceUrl: text(2000).nullish(),
    createdAt: time.optional(),
    // When it last changed: an older version never replaces a newer one.
    updatedAt: time.optional(),
  }),
  project: inProject,
  privateSummary: longText.nullish(),
});

const entrySchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("project"),
    name: text(500).min(1),
    description: longText.nullish(),
    instructions: longText.nullish(),
    archivedAt: time.nullish(),
    createdAt: time,
    updatedAt: time,
  }),
  recordSchema.extend({ kind: z.literal("save") }),
  z.object({
    kind: z.literal("note"),
    id: z.uuid(),
    title: text(300),
    body: text(MAX_NOTE).min(1),
    project: inProject,
    createdAt: time,
    updatedAt: time,
  }),
  z.object({
    kind: z.literal("draft"),
    id: z.uuid(),
    link: text(2000).nullish(),
    title: text(300).nullish(),
    note: text(MAX_NOTE).nullish(),
    createdAt: time,
  }),
]);

// As sent, with dates as text; and as read.
export type SentEntry = z.input<typeof entrySchema>;
type Entry = z.infer<typeof entrySchema>;
type EntryOf<K extends Entry["kind"]> = Extract<Entry, { kind: K }>;

export type ItemRecord = z.infer<typeof itemSchema>;
type SaveRecord = z.infer<typeof recordSchema>;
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
}: Row): z.input<typeof recordSchema> {
  return {
    ...toItemRecord(
      i,
      topics.map((t) => t.slug),
    ),
    // A placeholder's title isn't a description: let the other side write one.
    ...(!i.describedAt && { title: "" }),
    save: {
      status: s.status,
      title: s.title,
      note: s.note,
      tags: s.tags,
      sourceUrl: s.sourceUrl,
      createdAt: s.createdAt.toISOString(),
      updatedAt: s.updatedAt.toISOString(),
    },
    project: p && { name: p.name },
    privateSummary: summary,
  };
}

/**
 * Everything in your library and drafts as entries, projects first so what's in
 * them finds them. changedAt also counts a new description of a saved item.
 */
export async function listEntries(
  userId: string,
): Promise<{ id: string; changedAt: number; entry: SentEntry }[]> {
  const [projects, saves, notes, drafts] = await Promise.all([
    db.select().from(project).where(eq(project.userId, userId)),
    listSaves(userId),
    listNotes(userId),
    listDrafts(userId),
  ]);
  return [
    ...projects.map((p) => ({
      id: p.id,
      changedAt: p.updatedAt.getTime(),
      entry: {
        kind: "project" as const,
        name: p.name,
        description: p.description,
        instructions: p.instructions,
        archivedAt: p.archivedAt?.toISOString(),
        createdAt: p.createdAt.toISOString(),
        updatedAt: p.updatedAt.toISOString(),
      },
    })),
    ...saves.map((row) => ({
      id: row.save.id,
      changedAt: Math.max(
        row.item.updatedAt.getTime(),
        row.save.updatedAt.getTime(),
      ),
      entry: { kind: "save" as const, ...toRecord(row) },
    })),
    ...notes.map(({ note: n, project: p }) => ({
      id: n.id,
      changedAt: n.updatedAt.getTime(),
      entry: {
        kind: "note" as const,
        id: n.id,
        title: n.title,
        body: n.body,
        project: p && { name: p.name },
        createdAt: n.createdAt.toISOString(),
        updatedAt: n.updatedAt.toISOString(),
      },
    })),
    ...drafts.map((d) => ({
      id: d.id,
      changedAt: d.createdAt.getTime(),
      entry: {
        kind: "draft" as const,
        id: d.id,
        link: d.link,
        title: d.title,
        note: d.note,
        createdAt: d.createdAt.toISOString(),
      },
    })),
  ];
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
 * Elsewhere it's created from the record. An item that's already described here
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
  const details = {
    type: record.type,
    title: record.title,
    summary: record.summary,
    imageUrl: record.imageUrl?.startsWith("https://") ? record.imageUrl : null,
    authors: record.authors,
    published: record.published,
    publisher: record.publisher,
    doi: doiOf(record.doi ?? "") ?? doiOf(url),
    categoryId: topics[0],
    tags: parseTags(record.tags.join(",")).slice(0, 5),
    describedAt: new Date(),
  };
  const [written] = await db
    .insert(item)
    .values({ url, domain: domainOf(url), ...details })
    .onConflictDoUpdate({
      target: item.url,
      set: details,
      // Only a placeholder still waiting for its description.
      setWhere: isNull(item.describedAt),
    })
    .returning({ id: item.id });
  if (written) {
    await db.delete(itemTopic).where(eq(itemTopic.itemId, written.id));
    await setItemTopics(written.id, topics);
  }
  const [found] = await db
    .select({ id: item.id })
    .from(item)
    .where(eq(item.url, url));
  if (!found) throw new Error(`Item for ${url} is missing`);
  return { id: found.id, url, waiting: false };
}

/**
 * Adds or updates a save from a record, unless the one here is newer. Like the
 * other imports below, it says whether anything changed.
 */
async function importRecord(
  userId: string,
  record: SaveRecord,
  cats: Categories,
  syncedAt?: Date,
) {
  const found = await itemFromRecord(record, cats, userId);
  const { createdAt, updatedAt, sourceUrl } = record.save;
  const fieldsToSet = {
    updatedAt,
    syncedAt,
    sourceUrl: sourceUrl && canonicalUrl(sourceUrl),
    status: record.save.status,
    ...(found.waiting && record.save.title && { title: record.save.title }),
    note: record.save.note || null,
    tags: parseTags(record.save.tags.join(",")),
    projectId: record.project
      ? await projectFor(userId, record.project.name)
      : null,
  };
  const [kept] = await db
    .insert(save)
    .values({ userId, itemId: found.id, createdAt, ...fieldsToSet })
    .onConflictDoUpdate({
      target: [save.userId, save.itemId],
      set: fieldsToSet,
      setWhere: updatedAt && lt(save.updatedAt, updatedAt),
    })
    .returning({ id: save.id });
  if (!kept) return { ...found, changed: false };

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
  return { ...found, changed: true };
}

/**
 * Adds or updates a project. The newer version wins, but a description or
 * instructions are never replaced with nothing: a project made by syncing a
 * save has only a name.
 */
async function importProject(
  userId: string,
  { kind: _, ...values }: EntryOf<"project">,
  syncedAt?: Date,
) {
  const slug = slugify(values.name);
  if (!slug) throw new UserError("Use letters or numbers in the name.");
  const newer = sql`excluded.updated_at > ${project.updatedAt}`;
  const rows = await db
    .insert(project)
    .values({ userId, slug, syncedAt, ...values })
    .onConflictDoUpdate({
      target: [project.userId, project.slug],
      set: {
        description: sql`case when ${newer} then coalesce(excluded.description, ${project.description}) else coalesce(${project.description}, excluded.description) end`,
        instructions: sql`case when ${newer} then coalesce(excluded.instructions, ${project.instructions}) else coalesce(${project.instructions}, excluded.instructions) end`,
        archivedAt: sql`case when ${newer} then excluded.archived_at else ${project.archivedAt} end`,
        updatedAt: sql`greatest(${project.updatedAt}, excluded.updated_at)`,
      },
      setWhere: sql`${newer} or (${project.description} is null and excluded.description is not null) or (${project.instructions} is null and excluded.instructions is not null)`,
    })
    .returning({ id: project.id });
  return rows.length > 0;
}

/** Adds or updates a note, unless the one here is newer. */
async function importNote(
  userId: string,
  entry: EntryOf<"note">,
  syncedAt?: Date,
) {
  const { id, createdAt } = entry;
  const fieldsToSet = {
    title: entry.title,
    body: entry.body,
    projectId: entry.project
      ? await projectFor(userId, entry.project.name)
      : null,
    updatedAt: entry.updatedAt,
    syncedAt,
  };
  const rows = await db
    .insert(note)
    .values({ id, userId, createdAt, ...fieldsToSet })
    .onConflictDoUpdate({
      target: note.id,
      set: fieldsToSet,
      setWhere: and(
        eq(note.userId, userId),
        lt(note.updatedAt, entry.updatedAt),
      ),
    })
    .returning({ id: note.id });
  // It was moved to the library there, so it's no longer a draft here.
  await db.delete(draft).where(and(eq(draft.userId, userId), eq(draft.id, id)));
  return rows.length > 0;
}

/** Adds a draft, unless it's in the library here already. */
async function importDraft(
  userId: string,
  { id, link, title, note: text, createdAt }: EntryOf<"draft">,
  syncedAt?: Date,
) {
  const url = link ? canonicalUrl(link) : null;
  if (link ? !url : !text) throw new UserError("Not a link or a note.");
  const [sorted] = url
    ? await db
        .select({ id: save.id })
        .from(save)
        .innerJoin(item, eq(save.itemId, item.id))
        .where(
          and(
            eq(save.userId, userId),
            or(eq(item.url, url), eq(save.sourceUrl, url)),
          ),
        )
        .limit(1)
    : await db.select({ id: note.id }).from(note).where(eq(note.id, id));
  if (sorted) return false;
  await checkRoom(userId, 1);

  const values = {
    userId,
    // It's opened as it is, so "javascript:…" must not stay one.
    link: link && withScheme(link),
    url,
    title,
    note: text,
    createdAt,
    syncedAt,
  };
  if (!url) {
    const added = await db
      .insert(draft)
      .values({ id, ...values })
      .onConflictDoNothing()
      .returning({ id: draft.id });
    return added.length > 0;
  }
  const rows = await db
    .insert(draft)
    .values(values)
    .onConflictDoUpdate({
      target: [draft.userId, draft.url],
      set: {
        title: sql`coalesce(${draft.title}, excluded.title)`,
        note: sql`coalesce(${draft.note}, excluded.note)`,
      },
      setWhere: sql`(${draft.title} is null and excluded.title is not null) or (${draft.note} is null and excluded.note is not null)`,
    })
    .returning({ id: draft.id });
  return rows.length > 0;
}

/** A link moved to the library there is no longer a draft here, once its note is in the save. */
async function clearDraft(userId: string, url: string, record: SaveRecord) {
  const source = record.save.sourceUrl && canonicalUrl(record.save.sourceUrl);
  await db
    .delete(draft)
    .where(
      and(
        eq(draft.userId, userId),
        inArray(draft.url, source ? [url, source] : [url]),
        or(
          isNull(draft.note),
          sql`position(${draft.note} in ${record.save.note ?? ""}::text) > 0`,
        ),
      ),
    );
}

type Result =
  { ok: true; changed: boolean; url?: string } | { ok: false; error: string };

/** The links in a save or draft: its own, and where it was found. */
function linksOf(entry: Entry) {
  const links =
    entry.kind === "save"
      ? [entry.url, entry.save.sourceUrl]
      : entry.kind === "draft"
        ? [entry.link]
        : [];
  return links.flatMap((link) => (link && canonicalUrl(link)) || []);
}

/**
 * Imports entries one by one and reports how each went. syncedAt: when they
 * came from the hub, so they needn't be sent back.
 */
export async function importEntries(
  userId: string,
  entries: unknown[],
  syncedAt?: Date,
) {
  await use(userId, "sync", entries.length);

  const cats = await approvedCategories();
  const results: Result[] = [];
  let waiting = false;
  const all = entries.map((raw) => entrySchema.safeParse(raw));
  // Whoever runs the other copy can change its code, so what it says about a
  // site doesn't count: every one is checked here before anything is kept.
  const { refused, unchecked } = await vetLinks(
    all.flatMap(({ data }) => (data ? linksOf(data) : [])),
  );
  for (const parsed of all) {
    if (!parsed.success) {
      results.push({ ok: false, error: "Something in it isn't valid." });
      continue;
    }
    const entry = parsed.data;
    try {
      for (const link of linksOf(entry)) {
        const why = refused.get(link);
        if (why) throw refusalOf(domainOf(link), why);
        if (unchecked.has(link)) throw new UncheckedSite(domainOf(link));
      }
      let changed: boolean;
      let url: string | undefined;
      if (entry.kind === "project") {
        changed = await importProject(userId, entry, syncedAt);
      } else if (entry.kind === "note") {
        changed = await importNote(userId, entry, syncedAt);
      } else if (entry.kind === "draft") {
        changed = await importDraft(userId, entry, syncedAt);
      } else {
        const found = await importRecord(userId, entry, cats, syncedAt);
        await clearDraft(userId, found.url, entry);
        waiting ||= found.waiting;
        url = found.url;
        changed = found.changed;
      }
      results.push({ ok: true, changed, url });
    } catch (error) {
      results.push({
        ok: false,
        error:
          error instanceof UserError ? error.message : "Couldn't import it.",
      });
      if (!(error instanceof UserError)) console.error(error);
    }
  }
  if (waiting) describeLater();
  return results;
}

/** Up to MAX_RECORDS from a request, or an error that says so. */
export function batchOf(input: unknown) {
  const list = z.array(z.unknown()).max(MAX_RECORDS).safeParse(input);
  if (!list.success)
    throw new UserError(`Send up to ${MAX_RECORDS} at a time.`);
  return list.data;
}
