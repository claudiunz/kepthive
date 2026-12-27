import { and, countDistinct, desc, eq, inArray, notInArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { category, contribution, item, itemTopic, save } from "@/db/schema";
import { topicsOf } from "./categories";
import { notRefused } from "./sites";
import { hubUrl } from "./sync";
import { canonicalUrl } from "./urls";
import { UserError } from "./utils";

// The hive: what people shared alongside the things you have. It only uses
// public shares, never anyone's private saves.

const published = eq(contribution.status, "published");
export const MAX_SEEDS = 50;
const LIMIT = 8;

const relatedSchema = z.object({
  url: z.string(),
  title: z.string(),
  summary: z.string(),
  type: z.string(),
  domain: z.string(),
  imageUrl: z.string().nullable(),
  topics: z.array(z.object({ slug: z.string(), name: z.string() })),
  // How many people shared it.
  people: z.number(),
  // "kept": shared by people who shared yours. "topic": popular in its topics.
  reason: z.enum(["kept", "topic"]),
});
export type Related = z.infer<typeof relatedSchema>;

/** Items people shared alongside these ones, most shared first. */
export async function relatedTo(itemIds: string[]): Promise<Related[]> {
  if (!itemIds.length) return [];
  const people = countDistinct(contribution.userId);

  // People who shared any of these items...
  const sharers = db
    .selectDistinct({ userId: contribution.userId })
    .from(contribution)
    .where(and(published, inArray(contribution.itemId, itemIds)));
  // ...and what else they shared.
  const kept = await db
    .select({ itemId: contribution.itemId, people })
    .from(contribution)
    .where(
      and(
        published,
        inArray(contribution.userId, sharers),
        notInArray(contribution.itemId, itemIds),
      ),
    )
    .groupBy(contribution.itemId)
    .orderBy(desc(people))
    .limit(LIMIT);

  // Not enough yet: the most shared items in the same topics.
  const seen = [...itemIds, ...kept.map((k) => k.itemId)];
  const topicIds = db
    .selectDistinct({ id: itemTopic.categoryId })
    .from(itemTopic)
    .innerJoin(category, eq(itemTopic.categoryId, category.id))
    .where(
      and(
        inArray(itemTopic.itemId, itemIds),
        notInArray(category.slug, ["other"]),
      ),
    );
  const popular =
    kept.length < LIMIT
      ? await db
          .select({ itemId: contribution.itemId, people })
          .from(contribution)
          .innerJoin(itemTopic, eq(itemTopic.itemId, contribution.itemId))
          .where(
            and(
              published,
              inArray(itemTopic.categoryId, topicIds),
              notInArray(contribution.itemId, seen),
            ),
          )
          .groupBy(contribution.itemId)
          .orderBy(desc(people))
          .limit(LIMIT - kept.length)
      : [];

  const ranked = [
    ...kept.map((k) => ({ ...k, reason: "kept" as const })),
    ...popular.map((p) => ({ ...p, reason: "topic" as const })),
  ];
  if (!ranked.length) return [];
  const ids = ranked.map((r) => r.itemId);
  const [items, topics] = await Promise.all([
    db
      .select()
      .from(item)
      .where(and(inArray(item.id, ids), notRefused())),
    topicsOf(ids),
  ]);
  return ranked.flatMap((r) => {
    const found = items.find((i) => i.id === r.itemId);
    if (!found) return [];
    return [
      {
        url: found.url,
        title: found.title,
        summary: found.summary,
        type: found.type,
        domain: found.domain,
        imageUrl: found.imageUrl,
        topics: topics.get(found.id) ?? [],
        people: r.people,
        reason: r.reason,
      },
    ];
  });
}

/** The same, for links: what the hub's /api/related answers. */
export async function relatedToUrls(urls: string[]) {
  const canonical = urls
    .slice(0, MAX_SEEDS)
    .map((u) => canonicalUrl(u))
    .filter((u) => u !== null);
  if (!canonical.length) return [];
  const known = await db
    .select({ id: item.id })
    .from(item)
    .where(inArray(item.url, canonical));
  return relatedTo(known.map((k) => k.id));
}

/**
 * What people kept alongside these links, from the hive: here on the hub,
 * or asked from the hub by a self-hosted instance. The links are sent, not
 * stored.
 */
export async function communityFinds(urls: string[]): Promise<Related[]> {
  const hub = hubUrl();
  if (!hub) return relatedToUrls(urls);

  const response = await fetch(`${hub}/api/related`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ urls: urls.slice(0, MAX_SEEDS) }),
    signal: AbortSignal.timeout(15_000),
  }).catch(() => null);
  if (!response?.ok) {
    throw new UserError(
      `Couldn't reach ${new URL(hub).host}${response ? ` (${response.status})` : ""}.`,
    );
  }
  const body = z
    .object({ items: z.array(relatedSchema) })
    .safeParse(await response.json().catch(() => null));
  return body.success ? body.data.items : [];
}

/**
 * What others kept alongside a project's saves (projectId null: the general
 * library), or one saved item, without what you already have.
 */
export async function findsFor(
  userId: string,
  scope: { projectId: string | null } | { itemId: string },
) {
  const mine = await db
    .select({ url: item.url, itemId: save.itemId, projectId: save.projectId })
    .from(save)
    .innerJoin(item, eq(save.itemId, item.id))
    .where(eq(save.userId, userId))
    .orderBy(desc(save.createdAt));
  const seeds = mine.filter((s) =>
    "itemId" in scope
      ? s.itemId === scope.itemId
      : s.projectId === scope.projectId,
  );
  if (!seeds.length) return [];

  const have = new Set(mine.map((s) => s.url));
  const finds = await communityFinds(seeds.map((s) => s.url));
  return finds.filter((f) => !have.has(f.url));
}
