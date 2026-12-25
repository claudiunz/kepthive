import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { item, save } from "@/db/schema";
import { describeLater, placeholdersFor } from "./describing";
import { type ImportedLink, parseImportFile } from "./import-files";
import { allowance, use } from "./limits";
import { projectFor } from "./transfer";
import { canonicalUrl } from "./urls";
import { UserError } from "./utils";

// Imports a file of links from a browser or another app into your library.
// Links become placeholders, described later by this instance (see
// describing.ts), so an import of thousands is quick and runs no AI.

export const MAX_FILE_BYTES = 10 * 1024 * 1024;
const MAX_LINKS = 5000;
const BATCH = 500;

export type ImportResult = {
  source: string;
  // Links found in the file, links added, and links you already had.
  found: number;
  added: number;
  existing: number;
  // Over today's limit: these can be imported tomorrow.
  postponed: number;
};

export async function importFile(
  userId: string,
  text: string,
): Promise<ImportResult> {
  const parsed = parseImportFile(text);
  if (!parsed) {
    throw new UserError(
      "That file isn't one we can read. Export bookmarks as HTML, or Pocket, Raindrop or Karakeep as CSV, HTML or JSON.",
    );
  }

  // One per link, the first one in the file.
  const links = new Map<string, ImportedLink>();
  for (const link of parsed.links) {
    const url = canonicalUrl(link.url);
    if (url && !links.has(url)) links.set(url, { ...link, url });
  }
  if (!links.size) throw new UserError("No links found in that file.");
  if (links.size > MAX_LINKS) {
    throw new UserError(
      `That file has ${links.size} links. Import up to ${MAX_LINKS} at a time.`,
    );
  }

  // Skip what you already saved.
  const urls = [...links.keys()];
  const had = new Set<string>();
  for (let i = 0; i < urls.length; i += BATCH) {
    const rows = await db
      .select({ url: item.url })
      .from(save)
      .innerJoin(item, eq(save.itemId, item.id))
      .where(
        and(
          eq(save.userId, userId),
          inArray(item.url, urls.slice(i, i + BATCH)),
        ),
      );
    for (const { url } of rows) had.add(url);
  }
  const fresh = [...links.values()].filter((l) => !had.has(l.url));

  // Up to what today's limit allows; importing the file again adds the rest.
  const take = Math.min(fresh.length, await allowance(userId, "sync"));
  const adding = fresh.slice(0, take);
  if (take) await use(userId, "sync", take);

  const projects = new Map<string, string | null>();
  for (let i = 0; i < adding.length; i += BATCH) {
    const batch = adding.slice(i, i + BATCH);
    const items = await placeholdersFor(batch.map((l) => l.url));
    const values = [];
    for (const link of batch) {
      const found = items.get(link.url);
      if (!found) continue;
      if (link.folder && !projects.has(link.folder)) {
        projects.set(link.folder, await projectFor(userId, link.folder));
      }
      values.push({
        userId,
        itemId: found.id,
        title: (found.waiting && link.title?.trim().slice(0, 200)) || null,
        projectId: link.folder ? (projects.get(link.folder) ?? null) : null,
        status: link.status,
        note: link.note?.slice(0, 2000) || null,
        tags: link.tags,
        ...(link.addedAt && { createdAt: link.addedAt }),
      });
    }
    if (values.length)
      await db.insert(save).values(values).onConflictDoNothing();
  }
  if (adding.length) describeLater();

  return {
    source: parsed.source,
    found: links.size,
    added: adding.length,
    existing: had.size,
    postponed: fresh.length - adding.length,
  };
}
