import { and, asc, eq, isNull, or } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { category } from "@/db/schema";
import { notify } from "./notifications";
import { fields, UserError } from "./utils";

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
    .where(and(eq(category.slug, slug), eq(category.status, "approved")));
  return found ?? null;
}

/** The category with this slug, its parent, or "other". */
export function resolveCategory(
  slug: string,
  categories: { id: string; slug: string }[],
) {
  const bySlug = (s: string) => categories.find((c) => c.slug === s);
  const found = bySlug(slug) ?? bySlug(slug.split("/")[0]) ?? bySlug("other");
  if (!found) throw new Error("Category 'other' is missing");
  return found.id;
}

/** Matches a category and its subcategories, in a query joined on category. */
export function inCategory(id: string) {
  return or(eq(category.id, id), eq(category.parentId, id));
}

const slugify = (s: string) =>
  s
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

const suggestionSchema = z.object({
  name: z.string().trim().min(2).max(40),
  parentId: z.uuid().optional(),
  description: z.string().trim().min(10).max(500),
});

export async function suggestCategory(userId: string, form: FormData) {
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
    if (!parent) throw new UserError("Pick a top-level category.");
    slug = `${parent.slug}/${slug}`;
  }

  const [created] = await db
    .insert(category)
    .values({ slug, name, parentId, description, suggestedBy: userId })
    .onConflictDoNothing({ target: category.slug })
    .returning();
  if (!created) throw new UserError("That category already exists.");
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
