import { and, asc, count, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { note, project, save } from "@/db/schema";
import { fields, slugify, UserError } from "./utils";

const own = (userId: string, id: string) =>
  and(eq(project.id, id), eq(project.userId, userId));

/** Your projects with how many saves and notes each has, active ones first. */
export function listProjects(userId: string) {
  return db
    .select({
      id: project.id,
      name: project.name,
      slug: project.slug,
      archivedAt: project.archivedAt,
      saves: count(save.id),
      notes: db.$count(note, eq(note.projectId, project.id)),
    })
    .from(project)
    .leftJoin(save, eq(save.projectId, project.id))
    .where(eq(project.userId, userId))
    .groupBy(project.id)
    .orderBy(asc(project.archivedAt), asc(project.name));
}

export async function getProject(userId: string, slug: string) {
  const [found] = await db
    .select()
    .from(project)
    .where(and(eq(project.userId, userId), eq(project.slug, slug)));
  return found ?? null;
}

/**
 * The project id for a form or API value: a project slug or id, or empty for
 * the general library. Throws if it isn't one of your projects.
 */
export async function projectIdFor(userId: string, value: unknown) {
  if (typeof value !== "string" || value === "") return null;
  const isId = /^[0-9a-f-]{36}$/i.test(value);
  const [found] = await db
    .select({ id: project.id })
    .from(project)
    .where(
      and(
        eq(project.userId, userId),
        isId ? eq(project.id, value) : eq(project.slug, value),
      ),
    );
  if (!found) throw new UserError("Project not found.");
  return found.id;
}

const schema = z.object({
  name: z.string().trim().min(1).max(80),
  description: z.string().trim().max(1000).optional(),
});

export async function createProject(userId: string, form: FormData) {
  const parsed = schema.safeParse(fields(form));
  if (!parsed.success) throw new UserError("Give your project a name.");
  const slug = slugify(parsed.data.name);
  if (!slug) throw new UserError("Use letters or numbers in the name.");

  const [created] = await db
    .insert(project)
    .values({ userId, slug, ...parsed.data })
    .onConflictDoNothing()
    .returning();
  if (!created)
    throw new UserError("You already have a project with that name.");
  return created;
}

/** Archived projects are hidden from the switcher but keep their saves. */
export async function setArchived(
  userId: string,
  id: string,
  archived: boolean,
) {
  await db
    .update(project)
    .set({ archivedAt: archived ? new Date() : null })
    .where(own(userId, id));
}

/** Deletes a project. Its saves and notes move back to the general library. */
export async function deleteProject(userId: string, id: string) {
  await db.delete(project).where(own(userId, id));
}

export const activeProjects = (userId: string) =>
  db
    .select({ id: project.id, name: project.name, slug: project.slug })
    .from(project)
    .where(and(eq(project.userId, userId), isNull(project.archivedAt)))
    .orderBy(asc(project.name));
