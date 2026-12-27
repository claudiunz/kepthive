import {
  and,
  asc,
  count,
  eq,
  exists,
  inArray,
  isNotNull,
  isNull,
  lt,
  or,
  sql,
} from "drizzle-orm";
import { after } from "next/server";
import { db } from "@/db";
import { contribution, item, itemTopic, save } from "@/db/schema";
import { aiEnabled, type ExtractedThing, extract } from "./ai";
import { AiRefused, type Payer } from "./ai-balance";
import { approvedCategories, resolveTopics, setItemTopics } from "./categories";
import { describeFromPage, isNamed } from "./describe";
import { LimitError, use } from "./limits";
import { addMentions, safeMentions } from "./mentions";
import { type Page, readPage } from "./pages";
import { AdultSite, notRefused, RefusedSite } from "./sites";
import { canonicalUrl, doiOf, domainOf } from "./urls";
import { parseTags, UserError } from "./utils";

// Public items are described by this instance only, never by whoever sent the
// link. A link shared, synced, imported or saved with someone's own words becomes
// a placeholder, described in the background after the request is answered.

// Placeholders described per request, so background work stays short.
const PER_REQUEST = 2;
// How long to wait before trying a placeholder again after a failure.
const RETRY_AFTER = sql`now() - interval '1 hour'`;

/**
 * The item for a link, or a placeholder waiting to be described. userId: who
 * sent it, so a new link counts towards their limit.
 */
export async function itemForLink(link: string, userId?: string) {
  const url = canonicalUrl(link);
  if (!url) throw new UserError("Not a web link.");
  if (userId) {
    const [known] = await db
      .select({ id: item.id })
      .from(item)
      .where(eq(item.url, url));
    if (!known) await use(userId, "describe");
  }

  const cats = await approvedCategories();
  const [other] = resolveTopics(["other"], cats);
  const { hostname, pathname } = new URL(url);
  const [created] = await db
    .insert(item)
    .values({
      url,
      domain: domainOf(url),
      type: "other",
      // Shown until it's described.
      title: `${hostname}${pathname}`.replace(/\/$/, "").slice(0, 200),
      summary: "",
      categoryId: other,
      describedAt: null,
    })
    .onConflictDoNothing({ target: item.url })
    .returning({ id: item.id });
  if (created) await setItemTopics(created.id, [other]);

  const [found] = await db
    .select({ id: item.id, describedAt: item.describedAt })
    .from(item)
    .where(eq(item.url, url));
  if (!found) throw new Error(`Item for ${url} is missing`);
  return { id: found.id, url, waiting: !found.describedAt };
}

/**
 * Reads an item's page. If it leads to a refused site, or labels itself as for
 * adults, the item remembers.
 */
export async function readItem({ id, url }: { id: string; url: string }) {
  try {
    return await readPage(url);
  } catch (error) {
    if (error instanceof RefusedSite) {
      const leadsTo = error.host === domainOf(url) ? undefined : error.host;
      const labelledAdult =
        (error instanceof AdultSite && error.link) || undefined;
      if (leadsTo || labelledAdult)
        await db
          .update(item)
          .set({ leadsTo, labelledAdult })
          .where(eq(item.id, id));
    }
    throw error;
  }
}

/** An item's details from what the AI (or the page) found. */
export function itemDetails(
  url: string,
  thing: ExtractedThing,
  page?: Page | null,
) {
  return {
    type: thing.type,
    // The AI sometimes names a mention with nothing: the site will do.
    title: (thing.title.trim() || domainOf(url)).slice(0, 200),
    summary: thing.summary.slice(0, 500),
    imageUrl: page?.imageUrl,
    authors: (thing.authors.length
      ? thing.authors
      : (page?.authors ?? [])
    ).slice(0, 50),
    published: /^\d{4}(-\d{2}){0,2}$/.test(thing.published ?? "")
      ? thing.published
      : null,
    publisher: thing.publisher?.trim().slice(0, 200) || null,
    doi: doiOf(thing.doi ?? "") ?? doiOf(page?.doi ?? "") ?? doiOf(url),
    tags: parseTags(thing.tags.join(",")).slice(0, 5),
  };
}

/** Who saved an item first or, if nobody did, who shared it first. */
async function firstKeeper(itemId: string) {
  // By id, which sorts by when it was added here. An import has its own dates.
  const [saved] = await db
    .select({ userId: save.userId })
    .from(save)
    .where(eq(save.itemId, itemId))
    .orderBy(asc(save.id))
    .limit(1);
  if (saved) return saved.userId;
  const [shared] = await db
    .select({ userId: contribution.userId })
    .from(contribution)
    .where(eq(contribution.itemId, itemId))
    .orderBy(asc(contribution.id))
    .limit(1);
  return shared?.userId ?? null;
}

/**
 * Describes a placeholder from its page alone, with this instance's own AI and
 * neutral prompt: nothing anyone wrote about it goes in. Without a payer, it's
 * whoever has kept it longest. If the AI doesn't run for them, the page alone
 * describes it. Returns whether it was described. One on a refused site isn't
 * opened: it waits until the site is off the list.
 */
export async function describeItem(
  id: string,
  payer?: Payer,
): Promise<boolean> {
  // Claim it, so two requests don't describe the same item at once.
  const [claimed] = await db
    .update(item)
    .set({ describeTriedAt: new Date() })
    .where(
      and(
        eq(item.id, id),
        isNull(item.describedAt),
        or(isNull(item.describeTriedAt), lt(item.describeTriedAt, RETRY_AFTER)),
      ),
    )
    .returning();
  if (!claimed) return false;

  let page: Page | null;
  try {
    page = await readItem(claimed);
  } catch (error) {
    if (error instanceof RefusedSite) return false;
    throw error;
  }
  const cats = await approvedCategories();
  let thing = describeFromPage(claimed.url, page);
  let mentions: ExtractedThing[] = [];
  if (aiEnabled()) {
    try {
      const { output } = await extract(
        { url: claimed.url, page },
        cats.map((c) => c.slug),
        // No one's in particular, so there's no private summary to write.
        {
          payer: payer ?? (await firstKeeper(id)),
          summary: false,
        },
      );
      thing = {
        ...output.item,
        title: output.item.title.trim() || thing.title,
        summary: output.item.summary.trim() || thing.summary,
      };
      mentions = output.mentions;
    } catch (error) {
      // Without the page or the AI, try again later.
      if (!page) return false;
      if (!(error instanceof AiRefused))
        console.error("AI failed, describing from the page instead", error);
    }
  } else if (!page) {
    return false;
  }

  const topics = resolveTopics(thing.topics, cats);
  await db
    .update(item)
    .set({
      ...itemDetails(claimed.url, thing, page),
      categoryId: topics[0],
      describedAt: new Date(),
    })
    .where(eq(item.id, id));
  await db.delete(itemTopic).where(eq(itemTopic.itemId, id));
  await setItemTopics(id, topics);
  // Only their links: a page doesn't decide what another one is called.
  const mentionedIds = [];
  for (const { mentionUrl } of await safeMentions(mentions)) {
    if (mentionUrl === claimed.url) continue;
    mentionedIds.push((await itemForLink(mentionUrl)).id);
  }
  await addMentions(id, mentionedIds);
  // Its page has a name for it now, so people's own aren't needed. That's no
  // change of theirs, so its date stays.
  if (page && isNamed(page))
    await db
      .update(save)
      .set({ title: null, updatedAt: sql`${save.updatedAt}` })
      .where(and(eq(save.itemId, id), isNotNull(save.title)));
  return true;
}

/**
 * After the response is sent: describes this placeholder first, then others that
 * someone saved or shared, a couple per request. payer: for the first, as in
 * describeItem.
 */
export function describeLater(first?: string, payer?: Payer) {
  after(async () => {
    try {
      if (first) await describeItem(first, payer);
      const waiting = await db
        .select({ id: item.id })
        .from(item)
        .where(
          and(
            isNull(item.describedAt),
            notRefused(),
            // Not what a page only mentions: that can wait until someone
            // opens or saves it.
            or(
              exists(
                db
                  .select({ one: sql`1` })
                  .from(save)
                  .where(eq(save.itemId, item.id)),
              ),
              exists(
                db
                  .select({ one: sql`1` })
                  .from(contribution)
                  .where(eq(contribution.itemId, item.id)),
              ),
            ),
            or(
              isNull(item.describeTriedAt),
              lt(item.describeTriedAt, RETRY_AFTER),
            ),
          ),
        )
        .orderBy(asc(item.describeTriedAt))
        .limit(first ? PER_REQUEST - 1 : PER_REQUEST);
      for (const { id } of waiting) await describeItem(id);
    } catch (error) {
      console.error("Describing placeholders failed", error);
    }
  });
}

/**
 * Placeholders for many links at once, e.g. from an imported file. Returns each
 * link's item, and whether it's still waiting to be described: until then, a
 * title from the file can go on the save.
 */
export async function placeholdersFor(urls: string[]) {
  const items = new Map<string, { id: string; waiting: boolean }>();
  if (!urls.length) return items;
  const cats = await approvedCategories();
  const [other] = resolveTopics(["other"], cats);
  const created = await db
    .insert(item)
    .values(
      urls.map((url) => {
        const { hostname, pathname } = new URL(url);
        return {
          url,
          domain: domainOf(url),
          type: "other" as const,
          title: `${hostname}${pathname}`.replace(/\/$/, "").slice(0, 200),
          summary: "",
          categoryId: other,
          describedAt: null,
        };
      }),
    )
    .onConflictDoNothing({ target: item.url })
    .returning({ id: item.id });
  if (created.length) {
    await db
      .insert(itemTopic)
      .values(created.map(({ id }) => ({ itemId: id, categoryId: other })))
      .onConflictDoNothing();
  }
  const found = await db
    .select({ id: item.id, url: item.url, describedAt: item.describedAt })
    .from(item)
    .where(inArray(item.url, urls));
  for (const { id, url, describedAt } of found)
    items.set(url, { id, waiting: !describedAt });
  return items;
}

/** Placeholders in someone's library that can be tried now. */
function waitingFor(userId: string) {
  return and(
    isNull(item.describedAt),
    notRefused(),
    or(isNull(item.describeTriedAt), lt(item.describeTriedAt, RETRY_AFTER)),
    exists(
      db
        .select({ one: sql`1` })
        .from(save)
        .where(and(eq(save.itemId, item.id), eq(save.userId, userId))),
    ),
  );
}

/**
 * Describes a few placeholders in someone's library now, e.g. while the
 * import page is open. Each counts towards their new-links limit.
 */
export async function describeSome(userId: string, max = 3) {
  const next = await db
    .select({ id: item.id })
    .from(item)
    .where(waitingFor(userId))
    .orderBy(asc(item.createdAt))
    .limit(max);
  let described = 0;
  let limited: string | null = null;
  for (const { id } of next) {
    try {
      await use(userId, "describe");
    } catch (error) {
      if (!(error instanceof LimitError)) throw error;
      limited = error.message;
      break;
    }
    if (await describeItem(id, userId)) described++;
  }
  const [{ left }] = await db
    .select({ left: count() })
    .from(item)
    .where(waitingFor(userId));
  return { described, left, limited };
}
