import {
  and,
  asc,
  count,
  eq,
  exists,
  inArray,
  isNull,
  lt,
  or,
  sql,
} from "drizzle-orm";
import { after } from "next/server";
import { db } from "@/db";
import { item, itemTopic, save } from "@/db/schema";
import { aiEnabled, extract } from "./ai";
import { approvedCategories, resolveTopics, setItemTopics } from "./categories";
import { describeFromPage } from "./describe";
import { LimitError, use } from "./limits";
import type { Page } from "./pages";
import { itemDetails, readItem } from "./saves";
import { DangerousSite, notDangerous } from "./sites";
import { canonicalUrl, domainOf } from "./urls";
import { UserError } from "./utils";

// Public items are described by this instance only, never by whoever sent the
// link. A link shared or synced from another instance becomes a placeholder,
// described in the background after the request is answered.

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
 * Describes a placeholder from its page, with this instance's own AI and
 * neutral prompt. context: what the person sharing it wrote, if public.
 * Returns whether it was described. One on a dangerous site isn't opened: it
 * waits until the site is off the list.
 */
export async function describeItem(
  id: string,
  context?: string,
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
    if (error instanceof DangerousSite) return false;
    throw error;
  }
  const cats = await approvedCategories();
  let thing = describeFromPage(claimed.url, page, context);
  if (aiEnabled()) {
    try {
      const { output } = await extract(
        { url: claimed.url, text: context, page },
        cats.map((c) => c.slug),
        // No one's in particular, so there's no private summary to write.
        { summary: false },
      );
      thing = {
        ...output.item,
        title: output.item.title.trim() || thing.title,
        summary: output.item.summary.trim() || thing.summary,
      };
    } catch (error) {
      // Without the page or the AI, try again later.
      if (!page) return false;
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
  return true;
}

/**
 * After the response is sent: describes this placeholder first, then the
 * oldest others still waiting, a couple per request.
 */
export function describeLater(first?: { id: string; context?: string }) {
  after(async () => {
    try {
      if (first) await describeItem(first.id, first.context);
      const waiting = await db
        .select({ id: item.id })
        .from(item)
        .where(
          and(
            isNull(item.describedAt),
            notDangerous(),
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
 * Placeholders for many links at once, e.g. from an imported file. A title
 * from the file is shown until it's described. Returns each link's item id.
 */
export async function placeholdersFor(
  links: { url: string; title?: string }[],
) {
  const ids = new Map<string, string>();
  if (!links.length) return ids;
  const cats = await approvedCategories();
  const [other] = resolveTopics(["other"], cats);
  const created = await db
    .insert(item)
    .values(
      links.map(({ url, title }) => {
        const { hostname, pathname } = new URL(url);
        return {
          url,
          domain: domainOf(url),
          type: "other" as const,
          title: (
            title?.trim() || `${hostname}${pathname}`.replace(/\/$/, "")
          ).slice(0, 200),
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
    .select({ id: item.id, url: item.url })
    .from(item)
    .where(
      inArray(
        item.url,
        links.map((l) => l.url),
      ),
    );
  for (const { id, url } of found) ids.set(url, id);
  return ids;
}

/** Placeholders in someone's library that can be tried now. */
function waitingFor(userId: string) {
  return and(
    isNull(item.describedAt),
    notDangerous(),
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
    if (await describeItem(id)) described++;
  }
  const [{ left }] = await db
    .select({ left: count() })
    .from(item)
    .where(waitingFor(userId));
  return { described, left, limited };
}
