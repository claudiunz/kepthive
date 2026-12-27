import {
  aliasedTable,
  and,
  asc,
  eq,
  exists,
  inArray,
  isNull,
  or,
  sql,
} from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { category, item, itemTopic } from "@/db/schema";

// Its own name, so queries that already join category can still use it.
const topic = aliasedTable(category, "topic");

import { requireConfirmed } from "./email-confirmation";
import { use } from "./limits";
import { notify } from "./notifications";
import { fields, slugify, UserError } from "./utils";

export async function approvedCategories() {
  return db
    .select()
    .from(category)
    .where(eq(category.status, "approved"))
    .orderBy(asc(category.slug));
}

/** Top-level categories, each with its subcategories. */
export async function categoryTree() {
  const all = await approvedCategories();
  return all
    .filter((c) => !c.parentId)
    .map((parent) => ({
      ...parent,
      children: all.filter((c) => c.parentId === parent.id),
    }));
}

export async function getCategory(slug: string) {
  const [found] = await db
    .select()
    .from(category)
    .where(
      and(
        eq(category.slug, currentSlug(slug)),
        eq(category.status, "approved"),
      ),
    );
  return found ?? null;
}

/** Most topics an item can have. */
export const MAX_TOPICS = 3;

// Slugs that were renamed, so older saves and instances still match.
const ALIASES: Record<string, string> = { "tech/ai-tools": "tech/ai" };

/** A category's slug now, after any rename. */
export const currentSlug = (slug: string) => ALIASES[slug] ?? slug;

/** The category with this slug, its parent, or "other". */
export function resolveCategory(
  slug: string,
  categories: { id: string; slug: string }[],
) {
  const bySlug = (s: string) => categories.find((c) => c.slug === s);
  const wanted = ALIASES[slug] ?? slug;
  const found =
    bySlug(wanted) ?? bySlug(wanted.split("/")[0]) ?? bySlug("other");
  if (!found) throw new Error("Category 'other' is missing");
  return found.id;
}

/** Up to 3 category ids for these slugs, the main one first. */
export function resolveTopics(
  slugs: string[],
  categories: { id: string; slug: string }[],
) {
  const ids = [
    ...new Set(slugs.map((s) => resolveCategory(s, categories))),
  ].slice(0, MAX_TOPICS);
  return ids.length ? ids : [resolveCategory("other", categories)];
}

/** Slugs as the person chose them: known ones only, up to 3. */
export function cleanTopics(slugs: string[], categories: { slug: string }[]) {
  const known = new Set(categories.map((c) => c.slug));
  return [...new Set(slugs.map((s) => ALIASES[s] ?? s))]
    .filter((s) => known.has(s))
    .slice(0, MAX_TOPICS);
}

export async function setItemTopics(itemId: string, categoryIds: string[]) {
  if (!categoryIds.length) return;
  await db
    .insert(itemTopic)
    .values(categoryIds.map((categoryId) => ({ itemId, categoryId })))
    .onConflictDoNothing();
}

/** Each item's topics, the main one first. */
export async function topicsOf(itemIds: string[]) {
  const rows = itemIds.length
    ? await db
        .select({
          itemId: itemTopic.itemId,
          slug: category.slug,
          name: category.name,
          main: sql<boolean>`${category.id} = ${item.categoryId}`,
        })
        .from(itemTopic)
        .innerJoin(category, eq(itemTopic.categoryId, category.id))
        .innerJoin(item, eq(itemTopic.itemId, item.id))
        .where(inArray(itemTopic.itemId, itemIds))
        .orderBy(asc(category.name))
    : [];
  const byItem = new Map<string, { slug: string; name: string }[]>();
  for (const { itemId, main, ...topic } of rows) {
    const list = byItem.get(itemId) ?? [];
    if (main) list.unshift(topic);
    else list.push(topic);
    byItem.set(itemId, list);
  }
  return byItem;
}

/**
 * Matches items with a topic in this category or its subcategories, in a
 * query on item.
 */
export function inCategory(id: string) {
  return exists(
    db
      .select({ one: sql`1` })
      .from(itemTopic)
      .innerJoin(topic, eq(itemTopic.categoryId, topic.id))
      .where(
        and(
          eq(itemTopic.itemId, item.id),
          or(eq(topic.id, id), eq(topic.parentId, id)),
        ),
      ),
  );
}

const suggestionSchema = z.object({
  name: z.string().trim().min(2).max(40),
  parentId: z.uuid().optional(),
  description: z.string().trim().min(10).max(500),
});

export async function suggestCategory(userId: string, form: FormData) {
  await requireConfirmed(userId);
  const parsed = suggestionSchema.safeParse(fields(form));
  if (!parsed.success) {
    throw new UserError("Add a name and a short description with examples.");
  }
  const { name, parentId, description } = parsed.data;

  let slug = slugify(name);
  if (parentId) {
    const [parent] = await db
      .select()
      .from(category)
      .where(and(eq(category.id, parentId), isNull(category.parentId)));
    if (!parent) throw new UserError("Pick a top-level cell.");
    slug = `${parent.slug}/${slug}`;
  }

  await use(userId, "suggest");
  const [created] = await db
    .insert(category)
    .values({ slug, name, parentId, description, suggestedBy: userId })
    .onConflictDoNothing({ target: category.slug })
    .returning();
  if (!created) throw new UserError("That cell already exists.");
}

export async function pendingCategories() {
  return db
    .select()
    .from(category)
    .where(eq(category.status, "pending"))
    .orderBy(asc(category.createdAt));
}

export async function reviewCategory(
  reviewerId: string,
  id: string,
  approve: boolean,
  reason?: string,
) {
  const [reviewed] = await db
    .update(category)
    .set({
      status: approve ? "approved" : "rejected",
      reviewedBy: reviewerId,
      reviewedAt: new Date(),
      reason: reason || null,
    })
    .where(and(eq(category.id, id), eq(category.status, "pending")))
    .returning();

  if (reviewed?.suggestedBy) {
    await notify({
      userId: reviewed.suggestedBy,
      type: approve ? "category_approved" : "category_rejected",
      actorId: reviewerId,
      categoryId: reviewed.id,
    });
  }
}
