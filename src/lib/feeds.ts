import {
  and,
  avg,
  count,
  desc,
  eq,
  exists,
  gt,
  ilike,
  inArray,
  ne,
  or,
  type SQL,
  sql,
} from "drizzle-orm";
import { db } from "@/db";
import { category, contribution, item, save, user, vote } from "@/db/schema";
import { inCategory, topicsOf } from "./categories";
import { mentionIds } from "./mentions";
import { notDangerous } from "./sites";

const published = eq(contribution.status, "published");

/** In a query on items: those someone shared publicly. */
export const isPublic = () =>
  exists(
    db
      .select({ one: sql`1` })
      .from(contribution)
      .where(and(eq(contribution.itemId, item.id), published)),
  );

/** In a query on items: the public ones, and those this person saved. */
export function visibleTo(viewerId?: string) {
  if (!viewerId) return isPublic();
  return or(
    isPublic(),
    exists(
      db
        .select({ one: sql`1` })
        .from(save)
        .where(and(eq(save.itemId, item.id), eq(save.userId, viewerId))),
    ),
  );
}

const votes = sql<number>`(
  select count(*) from ${vote} where ${vote.contributionId} = ${contribution.id}
)`.mapWith(Number);

/** Public contributions with their item, category and author, newest first. */
function contributions(filter?: SQL, viewerId?: string) {
  return db
    .select({
      contribution,
      item: {
        id: item.id,
        title: item.title,
        summary: item.summary,
        url: item.url,
        domain: item.domain,
        type: item.type,
        imageUrl: item.imageUrl,
      },
      category: { slug: category.slug, name: category.name },
      author: { name: user.name, username: user.username },
      votes,
      voted: viewerId
        ? sql<boolean>`exists (select 1 from ${vote} where ${vote.contributionId} = ${contribution.id} and ${vote.userId} = ${viewerId})`
        : sql<boolean>`false`,
    })
    .from(contribution)
    .innerJoin(item, eq(contribution.itemId, item.id))
    .innerJoin(category, eq(item.categoryId, category.id))
    .innerJoin(user, eq(contribution.userId, user.id))
    .where(and(published, notDangerous(), filter))
    .orderBy(desc(contribution.createdAt))
    .limit(50);
}

export type FeedEntry = Awaited<ReturnType<typeof contributions>>[number];

export const latestFeed = () => contributions();

export const categoryFeed = (categoryId: string) =>
  contributions(inCategory(categoryId));

export const personFeed = (userId: string) =>
  contributions(eq(contribution.userId, userId));

/** New public contributions from the people, topics and collections you follow. */
export function followingFeed(userId: string) {
  const followed = (type: string) =>
    sql`(select target_id from follow where user_id = ${userId} and target_type = ${type})`;

  return contributions(
    and(
      ne(contribution.userId, userId),
      or(
        sql`${contribution.userId} in ${followed("user")}`,
        // Any of the item's topics, or their parent category.
        sql`${item.id} in (
          select it.item_id from item_topic it
          join category c on c.id = it.category_id
          where c.id::text in ${followed("category")}
            or c.parent_id::text in ${followed("category")}
        )`,
        sql`${item.id} in (
          select ci.item_id from collection_item ci
          where ci.collection_id::text in ${followed("collection")}
        )`,
      ),
    ),
  );
}

/** Items picked most in a category over the last 30 days. */
export async function mostKept(categoryId: string) {
  const picks = count(contribution.id);
  return db
    .select({
      item: { id: item.id, title: item.title, domain: item.domain },
      picks,
    })
    .from(contribution)
    .innerJoin(item, eq(contribution.itemId, item.id))
    .innerJoin(category, eq(item.categoryId, category.id))
    .where(
      and(
        published,
        notDangerous(),
        eq(contribution.kind, "pick"),
        gt(contribution.createdAt, sql`now() - interval '30 days'`),
        inCategory(categoryId),
      ),
    )
    .groupBy(item.id)
    .orderBy(desc(picks))
    .limit(10);
}

/** Items with at least one public contribution. */
export async function searchItems(query: string) {
  const pattern = `%${query}%`;
  return db
    .select({
      item,
      category: { slug: category.slug, name: category.name },
      contributions: count(contribution.id),
      rating: avg(contribution.rating),
    })
    .from(item)
    .innerJoin(category, eq(item.categoryId, category.id))
    .innerJoin(contribution, and(eq(contribution.itemId, item.id), published))
    .where(
      and(
        notDangerous(),
        or(
          ilike(item.title, pattern),
          ilike(item.summary, pattern),
          sql`array_to_string(${item.tags}, ' ') ilike ${pattern}`,
        ),
      ),
    )
    .groupBy(item.id, category.id)
    .orderBy(desc(count(contribution.id)))
    .limit(50);
}

/**
 * An item with its public contributions and related items. Hidden unless
 * someone shared it publicly or the viewer saved it. Shares of a dangerous
 * site don't count, so only people who saved it see it.
 */
export async function getItem(id: string, viewerId?: string, saved = false) {
  const [found] = await db
    .select({ item, category })
    .from(item)
    .innerJoin(category, eq(item.categoryId, category.id))
    .where(eq(item.id, id));
  if (!found) return null;

  const [shared, mentions, mentionedIn, topics] = await Promise.all([
    contributions(eq(contribution.itemId, id), viewerId),
    related(id, "mentions", viewerId),
    related(id, "mentionedIn", viewerId),
    topicsOf([id]),
  ]);
  if (!shared.length && !saved) return null;

  return {
    ...found,
    topics: topics.get(id) ?? [found.category],
    contributions: shared,
    mentions,
    mentionedIn,
  };
}

/** The items on the other side of a mention, if the viewer may see them. */
function related(
  itemId: string,
  side: "mentions" | "mentionedIn",
  viewerId?: string,
) {
  return db
    .select({ id: item.id, title: item.title, type: item.type })
    .from(item)
    .where(
      and(
        inArray(item.id, mentionIds(itemId, side, viewerId)),
        notDangerous(),
        visibleTo(viewerId),
      ),
    );
}
