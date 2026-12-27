import { and, desc, eq, inArray, type SQL, sql } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import { db } from "@/db";
import { category, extraction, item, note, project, save } from "@/db/schema";
import { STATUS_LABELS, typeLabel } from "./labels";
import { section } from "./markdown";
import { listNotes } from "./notes";
import { listSaves } from "./saves";
import { warningOn } from "./sites";

/**
 * What's in your library, newest first: everything, the general library
 * (projectId null), or one project's saves and notes. With ids, only those.
 */
export async function listKept(
  userId: string,
  projectId?: string | null,
  ids?: string[],
) {
  const [saves, notes] = await Promise.all([
    listSaves(userId, projectId, ids),
    listNotes(userId, projectId, ids),
  ]);
  return [
    ...saves.map((row) => ({ row, createdAt: row.save.createdAt })),
    ...notes.map((row) => ({ note: row, createdAt: row.note.createdAt })),
  ].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
}

export type Kept = Awaited<ReturnType<typeof listKept>>[number];

/**
 * The same without anything you wrote in a note. The private summary of a save
 * with a note goes too, as the AI had the note when it wrote it.
 */
export function withoutNotes(kept: Kept[]): Kept[] {
  return kept.flatMap((entry) => {
    if ("note" in entry) return [];
    const { item, save, summary, sharedTitle, mentions } = entry.row;
    const row = {
      ...entry.row,
      // Your own title for it may be the start of your note.
      ...(save.note && { item: { ...item, title: sharedTitle } }),
      save: { ...save, title: save.note ? null : save.title, note: null },
      summary: save.note ? null : summary,
      // Nor what the note mentions.
      mentions: save.note ? mentions.filter((m) => m.fromPage) : mentions,
    };
    return [{ ...entry, row }];
  });
}

/** A save or note in full, as Markdown. */
export function keptSection(entry: Kept) {
  if ("note" in entry) {
    const { note, project } = entry.note;
    const details = { Jar: project?.name };
    return section(note.title, note.createdAt, details, [note.body]);
  }
  const { save, item, topics, project, summary } = entry.row;
  return section(
    item.title,
    save.createdAt,
    {
      Warning: warningOn(entry.row),
      Link: item.url,
      "Found at": save.sourceUrl,
      Type: typeLabel(item.type),
      By: item.authors.join(", "),
      Published: item.published,
      Cells: topics.map((t) => t.name).join(", "),
      Tags: save.tags.join(", "),
      Status: STATUS_LABELS[save.status],
      Jar: project?.name,
    },
    [
      item.summary,
      save.note && `### My note\n\n${save.note}`,
      summary && `### Summary\n\n${summary}`,
    ],
  );
}

const MAX_FOUND = 20;

/** Words to look through. The title counts most. */
const words = (title: PgColumn, ...rest: (PgColumn | SQL)[]) =>
  sql`(setweight(to_tsvector('english', ${title}), 'A') || to_tsvector('english', concat_ws(' ', ${sql.join(
    rest.map((r) => sql`${r}`),
    sql`, `,
  )})))`;

/**
 * Searches your saves and notes by words, best match first. Any of the words
 * will do, and more of them rank higher. Without notes, what's in them can't be
 * found either, so a match doesn't give it away.
 */
export async function searchKept(
  userId: string,
  query: string,
  { projectId, notes }: { projectId?: string; notes: boolean },
) {
  const wanted = sql`replace(plainto_tsquery('english', ${query})::text, '&', '|')::tsquery`;
  const summary = sql`(select ${extraction.content} from ${extraction} where ${extraction.saveId} = ${save.id} and ${extraction.kind} = 'summary' order by ${extraction.createdAt} desc limit 1)`;
  const inSave = words(
    item.title,
    item.summary,
    sql`array_to_string(${item.tags}, ' ')`,
    sql`array_to_string(${save.tags}, ' ')`,
    sql`array_to_string(${item.authors}, ' ')`,
    item.publisher,
    // "youtube.com" is one word to Postgres: this finds it by "youtube" too.
    sql`replace(${item.domain}, '.', ' ')`,
    category.name,
    project.name,
    ...(notes
      ? [save.title, save.note, summary]
      : [
          sql`case when ${save.note} is null then concat_ws(' ', ${save.title}, ${summary}) end`,
        ]),
  );
  const inNote = words(note.title, note.body, project.name);
  const rank = (text: SQL) => sql<number>`ts_rank(${text}, ${wanted})`;

  const [saves, ownNotes] = await Promise.all([
    db
      .select({ id: save.id, rank: rank(inSave) })
      .from(save)
      .innerJoin(item, eq(save.itemId, item.id))
      .innerJoin(category, eq(item.categoryId, category.id))
      .leftJoin(project, eq(save.projectId, project.id))
      .where(
        and(
          eq(save.userId, userId),
          projectId ? eq(save.projectId, projectId) : undefined,
          sql`${inSave} @@ ${wanted}`,
        ),
      )
      .orderBy(desc(rank(inSave)), desc(save.createdAt))
      .limit(MAX_FOUND),
    notes
      ? db
          .select({ id: note.id, rank: rank(inNote) })
          .from(note)
          .leftJoin(project, eq(note.projectId, project.id))
          .where(
            and(
              eq(note.userId, userId),
              projectId ? eq(note.projectId, projectId) : undefined,
              sql`${inNote} @@ ${wanted}`,
            ),
          )
          .orderBy(desc(rank(inNote)), desc(note.createdAt))
          .limit(MAX_FOUND)
      : [],
  ]);
  const ids = [...saves, ...ownNotes]
    .sort((a, b) => b.rank - a.rank)
    .slice(0, MAX_FOUND)
    .map((found) => found.id);
  const kept = await listKept(userId, undefined, ids);
  const place = (entry: Kept) => ids.indexOf(idOf(entry));
  return kept.sort((a, b) => place(a) - place(b));
}

/**
 * Moves saves and notes to a project, and returns how many. Without notes, those
 * that have no link are left alone.
 */
export async function moveSaves(
  userId: string,
  ids: string[],
  projectId: string,
  notes: boolean,
) {
  const saves = await db
    .update(save)
    .set({ projectId })
    .where(and(eq(save.userId, userId), inArray(save.id, ids)))
    .returning({ id: save.id });
  if (!notes) return saves.length;
  const moved = await db
    .update(note)
    .set({ projectId })
    .where(and(eq(note.userId, userId), inArray(note.id, ids)))
    .returning({ id: note.id });
  return saves.length + moved.length;
}

export const idOf = (entry: Kept) =>
  "note" in entry ? entry.note.note.id : entry.row.save.id;
