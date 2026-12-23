import { listNotes } from "./notes";
import { listSaves } from "./saves";

/**
 * What's in your library, newest first: everything, the general library
 * (projectId null), or one project's saves and notes.
 */
export async function listKept(userId: string, projectId?: string | null) {
  const [saves, notes] = await Promise.all([
    listSaves(userId, projectId),
    listNotes(userId, projectId),
  ]);
  return [
    ...saves.map((row) => ({ row, createdAt: row.save.createdAt })),
    ...notes.map((row) => ({ note: row, createdAt: row.note.createdAt })),
  ].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
}
