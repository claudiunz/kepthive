import { and, eq, inArray, ne, or } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  CONTRIBUTION_KINDS,
  category,
  contribution,
  follow,
  item,
  itemTopic,
  save,
  vote,
} from "@/db/schema";
import {
  approvedCategories,
  cleanTopics,
  resolveTopics,
  setItemTopics,
  topicsOf,
} from "./categories";
import { linksIn } from "./drafts";
import { requireConfirmed } from "./email-confirmation";
import { MAX_PICK_NOTE } from "./labels";
import { use } from "./limits";
import { notify } from "./notifications";
import { checkShareable } from "./reports";
import { requireChecked } from "./sites";
import { domainOf } from "./urls";
import { UserError } from "./utils";

const schema = z.object({
  kind: z.enum(CONTRIBUTION_KINDS),
  rating: z.coerce.number().int().min(1).max(5).optional(),
  body: z.string().trim().max(10_000).optional(),
  // Topic slugs suggested for the item.
  topics: z.array(z.string().max(100)).max(3).default([]),
});

export type ContributionInput = z.infer<typeof schema>;

/** Checks a pick, review, tip or guide before it's shared. */
export function parseContribution(input: unknown): ContributionInput {
  const parsed = schema.safeParse(input);
  if (!parsed.success) throw new UserError("Check your rating and text.");
  const { kind, rating, body } = parsed.data;

  if (kind === "pick" && body && body.length > MAX_PICK_NOTE) {
    throw new UserError(
      `Keep a pick note to one line (${MAX_PICK_NOTE} characters).`,
    );
  }
  if (kind === "review" && !rating) throw new UserError("Add a rating.");
  if ((kind === "tip" || kind === "guide") && !body) {
    throw new UserError(`Write your ${kind}.`);
  }
  return parsed.data;
}

/**
 * Shares a pick, review, tip or guide on an item and returns its id. hubId is
 * its id on the hub, when this instance shared it there.
 */
export async function contribute(
  userId: string,
  itemId: string,
  { kind, rating, body, topics: suggested }: ContributionInput,
  hubId: string | null = null,
) {
  await use(userId, "share");
  const [target] = await db.select().from(item).where(eq(item.id, itemId));
  if (!target) throw new UserError("Item not found.");
  await checkShareable(userId, target);
  // What you write is public too, with any links in it.
  if (body) await requireChecked(...[...linksIn(body).keys()].map(domainOf));
  const cats = await approvedCategories();
  const topics = cleanTopics(suggested, cats);
  await fillTopics(target, topics, cats);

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
    topics,
    hubId,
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
      return existing.id;
    }
  }

  const [created] = await db
    .insert(contribution)
    .values({ userId, itemId, kind, ...values })
    .returning({ id: contribution.id });
  await notifyFollowers(userId, target);
  return created.id;
}

/**
 * Gives an item the suggested topics if it has none worth keeping: only
 * "other", e.g. when the AI couldn't place it. Otherwise a suggestion is a
 * vote, kept on the share.
 */
async function fillTopics(
  target: typeof item.$inferSelect,
  slugs: string[],
  cats: Awaited<ReturnType<typeof approvedCategories>>,
) {
  if (!slugs.length) return;
  const current = (await topicsOf([target.id])).get(target.id) ?? [];
  if (current.some((t) => t.slug !== "other")) return;

  const ids = resolveTopics(slugs, cats);
  await db.delete(itemTopic).where(eq(itemTopic.itemId, target.id));
  await setItemTopics(target.id, ids);
  await db
    .update(item)
    .set({ categoryId: ids[0] })
    .where(eq(item.id, target.id));
}

/** Notifies people who follow the author or one of the item's topics instantly. */
async function notifyFollowers(
  actorId: string,
  target: typeof item.$inferSelect,
) {
  // Each of the item's topics, and their parent categories.
  const topics = await db
    .select({ id: category.id, parentId: category.parentId })
    .from(itemTopic)
    .innerJoin(category, eq(itemTopic.categoryId, category.id))
    .where(eq(itemTopic.itemId, target.id));
  const categoryIds = [
    ...new Set(
      topics.flatMap((t) => [t.id, t.parentId]).filter((id) => id !== null),
    ),
  ];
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

/** Deletes one of your contributions and returns its hub id, if it has one. */
export async function deleteContribution(userId: string, id: string) {
  const [deleted] = await db
    .delete(contribution)
    .where(and(eq(contribution.id, id), eq(contribution.userId, userId)))
    .returning({ hubId: contribution.hubId });
  return deleted?.hubId ?? null;
}

/** Adds or removes your "this helped me" vote. */
export async function toggleVote(userId: string, contributionId: string) {
  await requireConfirmed(userId);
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
