import {
  and,
  avg,
  count,
  desc,
  eq,
  getTableColumns,
  ilike,
  or,
} from "drizzle-orm";
import { db } from "@/db";
import { save, tool, user } from "@/db/schema";

const isPublicReview = and(eq(save.toolId, tool.id), eq(save.isPublic, true));

/** Tools with at least one public review, most reviewed first. */
export async function searchTools(query?: string) {
  const match = query
    ? or(ilike(tool.name, `%${query}%`), ilike(tool.summary, `%${query}%`))
    : undefined;

  return db
    .select({
      ...getTableColumns(tool),
      reviews: count(save.id),
      rating: avg(save.rating),
    })
    .from(tool)
    .innerJoin(save, isPublicReview)
    .where(match)
    .groupBy(tool.id)
    .orderBy(desc(count(save.id)))
    .limit(50);
}

/** A tool and its public reviews, or null if nobody has reviewed it publicly. */
export async function getTool(domain: string) {
  const [found] = await db.select().from(tool).where(eq(tool.domain, domain));
  if (!found) return null;

  const reviews = await db
    .select({
      id: save.id,
      status: save.status,
      rating: save.rating,
      note: save.note,
      updatedAt: save.updatedAt,
      author: user.name,
    })
    .from(save)
    .innerJoin(user, eq(save.userId, user.id))
    .where(and(eq(save.toolId, found.id), eq(save.isPublic, true)))
    .orderBy(desc(save.updatedAt));

  return reviews.length ? { ...found, reviews } : null;
}
