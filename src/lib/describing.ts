import { and, asc, eq, isNull, lt, or, sql } from "drizzle-orm";
import { after } from "next/server";
import { db } from "@/db";
import { item, itemTopic } from "@/db/schema";
import { aiEnabled, extract } from "./ai";
import { approvedCategories, resolveTopics, setItemTopics } from "./categories";
import { describeFromPage } from "./describe";
import { use } from "./limits";
import { readPage } from "./pages";
import { itemDetails } from "./saves";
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
 */
export async function describeItem(id: string, context?: string) {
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
  if (!claimed) return;

  const page = await readPage(claimed.url);
  const cats = await approvedCategories();
  let thing = describeFromPage(claimed.url, page, context);
  if (aiEnabled()) {
    try {
      const { output } = await extract(
        { url: claimed.url, text: context, page },
        cats.map((c) => c.slug),
      );
      thing = {
        ...output.item,
        title: output.item.title.trim() || thing.title,
        summary: output.item.summary.trim() || thing.summary,
      };
    } catch (error) {
      // Without the page or the AI, try again later.
      if (!page) return;
      console.error("AI failed, describing from the page instead", error);
    }
  } else if (!page) {
    return;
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
