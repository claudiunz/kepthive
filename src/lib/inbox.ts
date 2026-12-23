import { and, count, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { inboxLink, note, save } from "@/db/schema";
import { type NoteInput, parseNote, titleOf } from "./notes";
import { createSave } from "./saves";
import { canonicalUrl } from "./urls";
import { fields, UserError } from "./utils";

// How many links and notes can wait at once, so an account can't fill the database.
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

async function checkRoom(userId: string, adding: number) {
  if ((await countInbox(userId)) + adding > MAX_WAITING) {
    throw new UserError(
      `Your Inbox holds up to ${MAX_WAITING} links and notes. Sort some first.`,
    );
  }
}

/**
 * Drops links in the Inbox, or a note when there's text and no link. Nothing is
 * fetched or described. A title and note, e.g. from the bookmarklet, are kept
 * when there's a single link.
 */
export async function addToInbox(userId: string, form: FormData) {
  const parsed = schema.safeParse(fields(form));
  if (!parsed.success) throw new UserError("That's too much at once.");
  if (!parsed.data.url && parsed.data.text) {
    await saveNote(userId, parseNote(form), null);
    return { added: 1, known: 0 };
  }
  const links = linksIn(parsed.data.url ?? "");
  if (!links.size) throw new UserError("Add a link or a note.");
  await checkRoom(userId, links.size);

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

/**
 * Saves one link with what it's about, e.g. from an AI assistant that can see
 * posts Kepthive can't. It goes through the Inbox, so if filing it in the
 * project fails, or there's no project, it waits there with its details.
 */
export async function saveLink(
  userId: string,
  { url, title, about }: { url: string; title?: string; about: string },
  projectId: string | null,
) {
  const form = new FormData();
  form.set("url", url);
  form.set("title", title ?? "");
  form.set("text", about);
  const [found, ...more] = linksIn(url).keys();
  if (!found || more.length) throw new UserError("Send one web link.");
  await addToInbox(userId, form);
  if (!projectId) return null;

  const [waiting] = await db
    .select({ id: inboxLink.id })
    .from(inboxLink)
    .where(and(eq(inboxLink.userId, userId), eq(inboxLink.url, found)));
  try {
    return (waiting && (await keepLink(userId, waiting.id, projectId))) ?? null;
  } catch (error) {
    if (!(error instanceof UserError)) throw error;
    throw new UserError(`${error.message} The link is waiting in the Inbox.`);
  }
}

/** Saves a note that has no link, in a project or, without one, the Inbox. */
export async function saveNote(
  userId: string,
  input: NoteInput,
  projectId: string | null,
) {
  const { text } = input;
  const title = titleOf(input);
  if (projectId) {
    await db.insert(note).values({ userId, projectId, title, body: text });
    return;
  }
  await checkRoom(userId, 1);
  await db.insert(inboxLink).values({ userId, title, note: text });
}

/** Your waiting links and notes, newest first. */
export function listInbox(userId: string) {
  return db
    .select()
    .from(inboxLink)
    .where(eq(inboxLink.userId, userId))
    .orderBy(desc(inboxLink.createdAt), desc(inboxLink.id));
}

export async function getWaiting(userId: string, id: string) {
  const [found] = await db.select().from(inboxLink).where(own(userId, id));
  return found ?? null;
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
 * If saving fails, the link stays in the Inbox. Returns the saved item, or
 * nothing for a note, which is kept as it is.
 */
export async function keepLink(
  userId: string,
  id: string,
  projectId: string | null,
) {
  const found = await getWaiting(userId, id);
  // Sorted already, e.g. in another tab.
  if (!found) return;
  if (!found.link) return keepNote(userId, id, projectId);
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
  return saved;
}

/** Moves a note out of the Inbox, once even if Keep is pressed twice. */
async function keepNote(userId: string, id: string, projectId: string | null) {
  await db.transaction(async (tx) => {
    const [taken] = await tx
      .delete(inboxLink)
      .where(own(userId, id))
      .returning();
    if (!taken) return;
    await tx.insert(note).values({
      userId,
      projectId,
      title: taken.title ?? "",
      body: taken.note ?? "",
    });
  });
}

export async function dismissLink(userId: string, id: string) {
  await db.delete(inboxLink).where(own(userId, id));
}
