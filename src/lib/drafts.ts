import { and, count, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { draft, item, note, save } from "@/db/schema";
import { itemForLink } from "./describing";
import { type NoteInput, parseNote, titleOf } from "./notes";
import { createSave, linkIn, type SaveInput, saveItem } from "./saves";
import {
  checkSites,
  DangerousSite,
  dangerIn,
  dangerousAmong,
  hostsOf,
} from "./sites";
import { canonicalUrl, domainOf } from "./urls";
import { fields, UserError } from "./utils";

// How many links and notes can wait at once, so an account can't fill the database.
const MAX_WAITING = 1000;

const schema = z.object({
  url: z.string().max(200_000).optional(),
  title: z.string().optional(),
  text: z.string().optional(),
});

const own = (userId: string, id: string) =>
  and(eq(draft.id, id), eq(draft.userId, userId));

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

/** Throws if this many more drafts don't fit. */
export async function checkRoom(userId: string, adding: number) {
  if ((await countDrafts(userId)) + adding > MAX_WAITING) {
    throw new UserError(
      `Drafts can hold up to ${MAX_WAITING} links and notes. Sort some first.`,
    );
  }
}

/**
 * Drops links in Drafts, or a note when there's text and no link. Nothing is
 * opened or described: only the sites' names are checked. A title and note,
 * e.g. from the bookmarklet, are kept when there's a single link.
 */
export async function addDrafts(userId: string, form: FormData) {
  const parsed = schema.safeParse(fields(form));
  if (!parsed.success) throw new UserError("That's too much at once.");
  if (!parsed.data.url && parsed.data.text) {
    await saveNote(userId, parseNote(form), null);
    return { added: 1, known: 0, dangerous: [] };
  }
  const links = linksIn(parsed.data.url ?? "");
  if (!links.size) throw new UserError("Add a link or a note.");
  await checkRoom(userId, links.size);

  const single = links.size === 1;
  const title = (single && parsed.data.title?.trim().slice(0, 300)) || null;
  const note = (single && parsed.data.text?.trim().slice(0, 2000)) || null;
  const rows = await db
    .insert(draft)
    .values(
      [...links].map(([url, link]) => ({ userId, url, link, title, note })),
    )
    // Dropped again: keep it once, with any details it was missing.
    .onConflictDoUpdate({
      target: [draft.userId, draft.url],
      set: {
        title: sql`coalesce(${draft.title}, excluded.title)`,
        note: sql`coalesce(${draft.note}, excluded.note)`,
        syncedAt: null,
      },
    })
    // Postgres sets xmax on rows it updated, not on new ones.
    .returning({ isNew: sql<boolean>`xmax = 0` });
  const added = rows.filter((r) => r.isNew).length;
  const dangerous = await checkSites([...links.keys()].map(domainOf));
  return { added, known: rows.length - added, dangerous: [...dangerous] };
}

/**
 * Saves one link with what it's about, e.g. from an AI assistant that can see
 * posts Kepthive can't. It goes through Drafts, so if filing it in the
 * project fails, or there's no project, it waits there with its details.
 * danger: the site, when that's why it's waiting.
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
  const { dangerous } = await addDrafts(userId, form);
  if (!projectId) return { saved: null, danger: dangerous[0] ?? null };

  const [waiting] = await db
    .select({ id: draft.id })
    .from(draft)
    .where(and(eq(draft.userId, userId), eq(draft.url, found)));
  try {
    const saved =
      waiting && (await moveToLibrary(userId, waiting.id, projectId));
    return { saved: saved ?? null, danger: null };
  } catch (error) {
    if (!(error instanceof UserError)) throw error;
    throw new UserError(`${error.message} The link is waiting in Drafts.`);
  }
}

/** Saves a note that has no link, in a project or, without one, Drafts. */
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
  await db.insert(draft).values({ userId, title, note: text });
}

/** Your waiting links and notes, newest first, with the danger in them, if any. */
export async function listDrafts(userId: string) {
  const drafts = await db
    .select()
    .from(draft)
    .where(eq(draft.userId, userId))
    .orderBy(desc(draft.createdAt), desc(draft.id));
  const dangerous = await dangerousAmong(drafts.flatMap(hostsOf));
  return drafts.map((d) => ({ ...d, danger: dangerIn(dangerous, d) }));
}

export async function getDraft(userId: string, id: string) {
  const [found] = await db.select().from(draft).where(own(userId, id));
  if (!found) return null;
  const dangerous = await dangerousAmong(hostsOf(found));
  return { ...found, danger: dangerIn(dangerous, found) };
}

export async function countDrafts(userId: string) {
  const [row] = await db
    .select({ waiting: count() })
    .from(draft)
    .where(eq(draft.userId, userId));
  return row.waiting;
}

/** Keeps a dangerous link in Drafts, unopened, until you decide about it. */
async function holdDangerous(
  userId: string,
  link: string,
  note: string | undefined,
  host: string,
) {
  const url = canonicalUrl(link);
  if (!url) return;
  const leadsTo = host === domainOf(url) ? null : host;
  const [waiting] = await db
    .update(draft)
    .set({ leadsTo })
    .where(and(eq(draft.userId, userId), eq(draft.url, url)))
    .returning({ id: draft.id });
  if (waiting) return;
  await checkRoom(userId, 1);
  await db
    .insert(draft)
    .values({ userId, link, url, leadsTo, note: note?.slice(0, 2000) || null })
    .onConflictDoNothing();
}

/**
 * Saves to the library, except a dangerous link: that waits in Drafts, and the
 * error says so.
 */
export async function saveOrDraft(
  userId: string,
  input: SaveInput,
  projectId: string | null,
) {
  try {
    return await createSave(userId, input, projectId);
  } catch (error) {
    const link = linkIn(input);
    // Without a link of yours, it's one the AI found: there's nothing to hold.
    if (!(error instanceof DangerousSite) || !link) throw error;
    await holdDangerous(userId, link, input.text, error.host);
    error.message +=
      " It's in Drafts, where you can delete it or move it to your library anyway.";
    throw error;
  }
}

/**
 * Turns a draft into a normal save, in a project or the general library.
 * If saving fails, the link stays in Drafts. Returns the saved item, or
 * nothing for a note, which is kept as it is. unopened: move a dangerous link
 * anyway, without reading or describing it.
 */
export async function moveToLibrary(
  userId: string,
  id: string,
  projectId: string | null,
  unopened = false,
) {
  const found = await getDraft(userId, id);
  // Sorted already, e.g. in another tab.
  if (!found) return;
  if (!found.link) return keepNote(userId, id, projectId);
  const { link, leadsTo } = found;
  const text = found.note ?? undefined;
  const saved = unopened
    ? await keepUnopened(userId, link, leadsTo, projectId)
    : await createSave(userId, { url: link, text }, projectId).catch(
        async (error) => {
          if (error instanceof DangerousSite)
            await holdDangerous(userId, link, text, error.host);
          throw error;
        },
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
  await dismissDraft(userId, id);
  return saved;
}

/**
 * Saves a link as it is. Its item is a placeholder, described if the site turns
 * out to be fine after all.
 */
async function keepUnopened(
  userId: string,
  link: string,
  leadsTo: string | null,
  projectId: string | null,
) {
  const { id } = await itemForLink(link, userId);
  if (leadsTo) await db.update(item).set({ leadsTo }).where(eq(item.id, id));
  await saveItem(userId, id, projectId);
  const [kept] = await db.select().from(item).where(eq(item.id, id));
  return kept;
}

/** Moves a note out of Drafts, once even if the button is pressed twice. */
async function keepNote(userId: string, id: string, projectId: string | null) {
  await db.transaction(async (tx) => {
    const [taken] = await tx.delete(draft).where(own(userId, id)).returning();
    if (!taken) return;
    await tx.insert(note).values({
      // The same id, so other synced copies know it's the same note.
      id: taken.id,
      userId,
      projectId,
      title: taken.title ?? "",
      body: taken.note ?? "",
    });
  });
}

export async function dismissDraft(userId: string, id: string) {
  await db.delete(draft).where(own(userId, id));
}
