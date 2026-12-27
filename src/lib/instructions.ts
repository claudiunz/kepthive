import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { item, project, save, user } from "@/db/schema";
import { aiEnabled, suggestInstructions } from "./ai";

const MAX = 1000;
const clean = (text: unknown) =>
  typeof text === "string" && text.trim() ? text.trim().slice(0, MAX) : null;

/** Your instructions plus the project's, as one block for the AI. */
export async function instructionsFor(
  userId: string,
  projectId: string | null,
) {
  const [mine] = await db
    .select({ instructions: user.instructions })
    .from(user)
    .where(eq(user.id, userId));
  const [theirs] = projectId
    ? await db
        .select({ name: project.name, instructions: project.instructions })
        .from(project)
        .where(and(eq(project.id, projectId), eq(project.userId, userId)))
    : [];

  return [
    mine?.instructions,
    theirs?.instructions &&
      `For the project "${theirs.name}":\n${theirs.instructions}`,
  ]
    .filter(Boolean)
    .join("\n\n");
}

export async function setUserInstructions(userId: string, text: unknown) {
  await db
    .update(user)
    .set({ instructions: clean(text) })
    .where(eq(user.id, userId));
}

export async function setProjectInstructions(
  userId: string,
  projectId: string,
  text: unknown,
) {
  await db
    .update(project)
    .set({ instructions: clean(text) })
    .where(and(eq(project.id, projectId), eq(project.userId, userId)));
}

/** Instructions proposed from your saves, or a project's saves. */
export async function proposeInstructions(
  userId: string,
  projectId: string | null,
) {
  if (!aiEnabled()) return null;
  const rows = await db
    .select({
      status: save.status,
      note: save.note,
      tags: save.tags,
      type: item.type,
      title: sql<string>`coalesce(${save.title}, ${item.title})`,
      itemTags: item.tags,
    })
    .from(save)
    .innerJoin(item, eq(save.itemId, item.id))
    .where(
      and(
        eq(save.userId, userId),
        projectId ? eq(save.projectId, projectId) : undefined,
      ),
    )
    .orderBy(desc(save.createdAt))
    .limit(40);
  if (rows.length === 0) return null;

  const saves = rows
    .map(
      (r) =>
        `- [${r.status}] ${r.type}: ${r.title} (${[...r.tags, ...r.itemTags].join(", ")})${r.note ? `. Note: ${r.note.slice(0, 200)}` : ""}`,
    )
    .join("\n");

  const [found] = projectId
    ? await db
        .select({ name: project.name, description: project.description })
        .from(project)
        .where(and(eq(project.id, projectId), eq(project.userId, userId)))
    : [];
  const purpose =
    found && [found.name, found.description].filter(Boolean).join(": ");
  return suggestInstructions(saves, userId, purpose || undefined);
}
