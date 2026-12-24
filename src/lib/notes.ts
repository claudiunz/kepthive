import { and, desc, eq, inArray, isNull, type SQL } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { note, project } from "@/db/schema";
import { projectIdFor } from "./projects";
import { fields, UserError } from "./utils";

export const MAX_NOTE = 10_000;

export type NoteInput = { title?: string; text: string };

const schema = z.object({
  title: z.string().trim().max(300).optional(),
  text: z.string().trim().min(1).max(MAX_NOTE),
});

export function parseNote(form: FormData): NoteInput {
  const parsed = schema.safeParse(fields(form));
  if (!parsed.success) {
    throw new UserError(
      `Write a note of up to ${MAX_NOTE.toLocaleString("en")} characters.`,
    );
  }
  return parsed.data;
}

/** A note's title, or its first line when you gave none. */
export const titleOf = ({ title, text }: NoteInput) =>
  title || text.split(/\r?\n/)[0].slice(0, 80);

const own = (userId: string, id: string) =>
  and(eq(note.id, id), eq(note.userId, userId));

const withProject = () =>
  db
    .select({ note, project: { name: project.name } })
    .from(note)
    .leftJoin(project, eq(note.projectId, project.id));

/**
 * Your notes: all, the general library's (projectId null), or a project's. With
 * ids, only those notes.
 */
export function listNotes(
  userId: string,
  projectId?: string | null,
  ids?: string[],
) {
  let inProject: SQL | undefined;
  if (projectId === null) inProject = isNull(note.projectId);
  else if (projectId) inProject = eq(note.projectId, projectId);
  return withProject()
    .where(
      and(eq(note.userId, userId), inProject, ids && inArray(note.id, ids)),
    )
    .orderBy(desc(note.createdAt));
}

export async function getNote(userId: string, id: string) {
  const [found] = await withProject().where(own(userId, id));
  return found ?? null;
}

export async function updateNote(userId: string, id: string, form: FormData) {
  const input = parseNote(form);
  await db
    .update(note)
    .set({
      title: titleOf(input),
      body: input.text,
      projectId: await projectIdFor(userId, form.get("project")),
    })
    .where(own(userId, id));
}

export async function deleteNote(userId: string, id: string) {
  await db.delete(note).where(own(userId, id));
}
