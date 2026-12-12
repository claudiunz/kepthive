import { and, eq, inArray, ne, or } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  CONTRIBUTION_KINDS,
  category,
  contribution,
  follow,
  item,
  save,
  vote,
} from "@/db/schema";
import { notify } from "./notifications";
import { fields, UserError } from "./utils";

const schema = z.object({
  kind: z.enum(CONTRIBUTION_KINDS),
  rating: z.coerce.number().int().min(1).max(5).optional(),
  body: z.string().trim().max(10_000).optional(),
});

/** Shares a pick, review, tip or guide on an item. */
export async function contribute(
  userId: string,
  itemId: string,
  form: FormData,
) {
  const parsed = schema.safeParse(fields(form));
  if (!parsed.success) throw new UserError("Check your rating and text.");
  const { kind, rating, body } = parsed.data;

  if (kind === "pick" && body && body.length > 280) {
    throw new UserError("Keep a pick note to one line (280 characters).");
  }
  if (kind === "review" && !rating) throw new UserError("Add a rating.");
  if ((kind === "tip" || kind === "guide") && !body) {
    throw new UserError(`Write your ${kind}.`);
  }

  const [target] = await db.select().from(item).where(eq(item.id, itemId));
  if (!target) throw new UserError("Item not found.");

  // A pick means you kept it.
  if (kind === "pick") {
    await db
      .insert(save)
      .values({ userId, itemId, status: "kept" })
      .onConflictDoUpdate({
        target: [save.userId, save.itemId],
        set: { status: "kept" },
      });
  }

  const values = {
    rating: kind === "review" ? rating : null,
    body: body ?? null,
  };

  // Picks and reviews are one per user per item: update yours if it exists.
  if (kind === "pick" || kind === "review") {
    const [existing] = await db
      .select({ id: contribution.id })
      .from(contribution)
      .where(
        and(
          eq(contribution.userId, userId),
          eq(contribution.itemId, itemId),
          eq(contribution.kind, kind),
        ),
      );
    if (existing) {
      await db
        .update(contribution)
        .set(values)
        .where(eq(contribution.id, existing.id));
      return;
    }
  }

  await db.insert(contribution).values({ userId, itemId, kind, ...values });
  await notifyFollowers(userId, target);
}

/** Notifies people who follow the author or the item's category instantly. */
async function notifyFollowers(
  actorId: string,
  target: typeof item.$inferSelect,
) {
  const [cat] = await db
    .select({ parentId: category.parentId })
    .from(category)
    .where(eq(category.id, target.categoryId));

  const categoryIds = [target.categoryId, cat?.parentId].filter(
    (id): id is string => !!id,
  );
  const followers = await db
    .selectDistinct({ userId: follow.userId })
    .from(follow)
    .where(
      and(
        eq(follow.notify, "instant"),
        ne(follow.userId, actorId),
        or(
          and(eq(follow.targetType, "user"), eq(follow.targetId, actorId)),
          and(
            eq(follow.targetType, "category"),
            inArray(follow.targetId, categoryIds),
          ),
        ),
      ),
    );

  await notify(
    ...followers.map((f) => ({
      userId: f.userId,
      type: "new_contribution" as const,
      actorId,
      itemId: target.id,
    })),
  );
}

export async function deleteContribution(userId: string, id: string) {
  await db
    .delete(contribution)
    .where(and(eq(contribution.id, id), eq(contribution.userId, userId)));
}

/** Adds or removes your "this helped me" vote. */
export async function toggleVote(userId: string, contributionId: string) {
  const [added] = await db
    .insert(vote)
    .values({ userId, contributionId })
    .onConflictDoNothing()
    .returning();
  if (!added) {
    await db
      .delete(vote)
      .where(
        and(eq(vote.userId, userId), eq(vote.contributionId, contributionId)),
      );
  }
}
