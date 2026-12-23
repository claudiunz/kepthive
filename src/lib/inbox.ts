import { and, count, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { inboxLink, save } from "@/db/schema";
import { createSave } from "./saves";
import { canonicalUrl } from "./urls";
import { fields, UserError } from "./utils";

// How many links can wait at once, so an account can't fill the database.
const MAX_WAITING = 1000;

const schema = z.object({
  url: z.string().max(200_000).optional(),
  title: z.string().optional(),
  text: z.string().optional(),
});

const own = (userId: string, id: string) =>
  and(eq(inboxLink.id, id), eq(inboxLink.userId, userId));

/**
 * The links in some pasted text, by canonical URL: every http(s) address, and
 * words like "example.com/page" on lines without one.
 */
export function linksIn(text: string) {
  const links = new Map<string, string>();
  for (const line of text.split(/\n/)) {
    const found =
      line.match(/https?:\/\/[^\s<>"]+/gi) ??
      line.match(/(?<!\S)[\w-]+(\.[\w-]+)*\.[a-z]{2,}([/?#:]\S*)?(?!\S)/gi) ??
      [];
    for (const match of found) {
      let typed = match.replace(/[.,;:!?'\]]+$/, "");
      // "(https://…)", but not Wikipedia's "/Alien_(film)".
      if (!typed.includes("(")) typed = typed.replace(/\).*$/, "");
      const link = typed.includes("://") ? typed : `https://${typed}`;
      const url = link.length <= 2000 && canonicalUrl(link);
      if (url && !links.has(url)) links.set(url, link);
    }
  }
  return links;
}

/**
 * Drops links in the Inbox. Nothing is fetched or described. A title and note,
 * e.g. from the bookmarklet, are kept when there's a single link.
 */
export async function addToInbox(userId: string, form: FormData) {
  const parsed = schema.safeParse(fields(form));
  if (!parsed.success) throw new UserError("That's too much at once.");
  const links = linksIn(parsed.data.url ?? "");
  if (!links.size) throw new UserError("Add at least one link.");
  if ((await countInbox(userId)) + links.size > MAX_WAITING) {
    throw new UserError(
      `Your Inbox holds up to ${MAX_WAITING} links. Sort some first.`,
    );
  }

  const single = links.size === 1;
  const title = (single && parsed.data.title?.trim().slice(0, 300)) || null;
  const note = (single && parsed.data.text?.trim().slice(0, 2000)) || null;
  const rows = await db
    .insert(inboxLink)
    .values(
      [...links].map(([url, link]) => ({ userId, url, link, title, note })),
    )
    // Dropped again: keep it once, with any details it was missing.
    .onConflictDoUpdate({
      target: [inboxLink.userId, inboxLink.url],
      set: {
        title: sql`coalesce(${inboxLink.title}, excluded.title)`,
        note: sql`coalesce(${inboxLink.note}, excluded.note)`,
      },
    })
    // Postgres sets xmax on rows it updated, not on new ones.
    .returning({ isNew: sql<boolean>`xmax = 0` });
  const added = rows.filter((r) => r.isNew).length;
  return { added, known: rows.length - added };
}

/** Your waiting links, newest first. */
export function listInbox(userId: string) {
  return db
    .select()
    .from(inboxLink)
    .where(eq(inboxLink.userId, userId))
    .orderBy(desc(inboxLink.createdAt), desc(inboxLink.id));
}

export async function countInbox(userId: string) {
  const [row] = await db
    .select({ waiting: count() })
    .from(inboxLink)
    .where(eq(inboxLink.userId, userId));
  return row.waiting;
}

/**
 * Turns an Inbox link into a normal save, in a project or the general library.
 * If saving fails, the link stays in the Inbox.
 */
export async function keepLink(
  userId: string,
  id: string,
  projectId: string | null,
) {
  const [found] = await db.select().from(inboxLink).where(own(userId, id));
  // Sorted already, e.g. in another tab.
  if (!found) return;
  const saved = await createSave(
    userId,
    { url: found.link, text: found.note ?? undefined },
    projectId,
  );
  // If it was in your library already, that save doesn't have this note yet.
  if (found.note) {
    await db
      .update(save)
      .set({
        note: sql`concat_ws(E'\\n\\n', ${save.note}, ${found.note}::text)`,
      })
      .where(
        and(
          eq(save.userId, userId),
          eq(save.itemId, saved.id),
          sql`position(${found.note}::text in coalesce(${save.note}, '')) = 0`,
        ),
      );
  }
  await dismissLink(userId, id);
}

export async function dismissLink(userId: string, id: string) {
  await db.delete(inboxLink).where(own(userId, id));
}
