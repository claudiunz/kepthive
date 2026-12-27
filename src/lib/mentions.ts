import { and, eq, inArray, sql } from "drizzle-orm";
import { union } from "drizzle-orm/pg-core";
import { db } from "@/db";
import { item, mention, save, saveMention } from "@/db/schema";
import type { ExtractedThing } from "./ai";
import { isHub } from "./hub";
import { checkSites, notRefused } from "./sites";
import { canonicalUrl, domainOf } from "./urls";

// The things a link mentions. What its page says is for everyone. What came
// from someone's own words, such as a note, stays on their save.

/** The first few things mentioned that have a link, without those on refused sites. */
export async function safeMentions(mentions: ExtractedThing[]) {
  const linked = mentions.slice(0, 3).flatMap((thing) => {
    const mentionUrl = thing.url && canonicalUrl(thing.url);
    return mentionUrl ? [{ mentionUrl, thing }] : [];
  });
  const refused = await checkSites(linked.map((m) => domainOf(m.mentionUrl)));
  return linked.filter((m) => !refused.has(domainOf(m.mentionUrl)));
}

/** Adds what an item mentions, for everyone. On the hub, only from its page. */
export async function addMentions(itemId: string, mentionedIds: string[]) {
  if (!mentionedIds.length) return;
  const fromPage = isHub();
  // A page can name the same link twice.
  const ids = [...new Set(mentionedIds)];
  await db
    .insert(mention)
    .values(ids.map((mentionedId) => ({ itemId, mentionedId, fromPage })))
    .onConflictDoUpdate({
      target: [mention.itemId, mention.mentionedId],
      set: { fromPage },
    });
}

/** Adds what someone's own words mention, for them alone. */
export async function addOwnMentions(saveId: string, mentionedIds: string[]) {
  if (!mentionedIds.length) return;
  await db
    .insert(saveMention)
    .values(mentionedIds.map((mentionedId) => ({ saveId, mentionedId })))
    .onConflictDoNothing();
}

/**
 * In a query on mentions: those for everyone. On the hub, older ones may come
 * from a note, so they wait until the page is read again. On your own
 * instance, they're all yours.
 */
const forEveryone = () => (isHub() ? eq(mention.fromPage, true) : undefined);

/** The ids of what an item mentions, or of what mentions it, for a viewer. */
export function mentionIds(
  itemId: string,
  side: "mentions" | "mentionedIn",
  viewerId?: string,
) {
  const forward = side === "mentions";
  const shared = db
    .select({ id: forward ? mention.mentionedId : mention.itemId })
    .from(mention)
    .where(
      and(
        eq(forward ? mention.itemId : mention.mentionedId, itemId),
        forEveryone(),
      ),
    );
  if (!viewerId) return shared;
  const own = db
    .select({ id: forward ? saveMention.mentionedId : save.itemId })
    .from(saveMention)
    .innerJoin(save, eq(saveMention.saveId, save.id))
    .where(
      and(
        eq(save.userId, viewerId),
        eq(forward ? save.itemId : saveMention.mentionedId, itemId),
      ),
    );
  return union(shared, own);
}

/**
 * What the items behind these saves mention, for the person who saved them.
 * fromPage: false when it may come from their own words.
 */
export async function mentionsOf(saves: { id: string; itemId: string }[]) {
  if (!saves.length) return [];
  const links = union(
    db
      .select({
        itemId: mention.itemId,
        mentionedId: mention.mentionedId,
        fromPage: mention.fromPage,
      })
      .from(mention)
      .where(
        and(
          inArray(
            mention.itemId,
            saves.map((s) => s.itemId),
          ),
          forEveryone(),
        ),
      ),
    db
      .select({
        itemId: save.itemId,
        mentionedId: saveMention.mentionedId,
        fromPage: sql<boolean>`false`,
      })
      .from(saveMention)
      .innerJoin(save, eq(saveMention.saveId, save.id))
      .where(
        inArray(
          save.id,
          saves.map((s) => s.id),
        ),
      ),
  ).as("links");
  // Both can name the same thing. Then the page does, so that's what counts.
  return db
    .select({
      itemId: links.itemId,
      item,
      fromPage: sql<boolean>`bool_or(${links.fromPage})`,
    })
    .from(links)
    .innerJoin(item, eq(links.mentionedId, item.id))
    .where(notRefused())
    .groupBy(links.itemId, item.id);
}
