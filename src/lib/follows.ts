import { and, count, eq } from "drizzle-orm";
import { db } from "@/db";
import {
  category,
  collection,
  FOLLOW_TARGETS,
  type FollowTarget,
  follow,
  notification,
  user,
} from "@/db/schema";
import { requireConfirmed } from "./email-confirmation";
import { notify } from "./notifications";
import { UserError } from "./utils";

async function targetExists(type: FollowTarget, id: string) {
  const uuid = /^[0-9a-f-]{36}$/i;
  if (type === "user") {
    const [found] = await db.select().from(user).where(eq(user.id, id));
    return !!found;
  }
  if (!uuid.test(id)) return false;
  if (type === "category") {
    const [found] = await db
      .select()
      .from(category)
      .where(and(eq(category.id, id), eq(category.status, "approved")));
    return !!found;
  }
  const [found] = await db
    .select()
    .from(collection)
    .where(and(eq(collection.id, id), eq(collection.visibility, "public")));
  return !!found;
}

const isTarget = (v: string): v is FollowTarget =>
  (FOLLOW_TARGETS as readonly string[]).includes(v);

const where = (userId: string, type: FollowTarget, id: string) =>
  and(
    eq(follow.userId, userId),
    eq(follow.targetType, type),
    eq(follow.targetId, id),
  );

/** Follows a person, topic or collection, or unfollows it. */
export async function toggleFollow(userId: string, type: string, id: string) {
  if (!isTarget(type)) throw new UserError("Can't follow that.");
  if (type === "user" && id === userId) {
    throw new UserError("You can't follow yourself.");
  }

  const deleted = await db
    .delete(follow)
    .where(where(userId, type, id))
    .returning();
  if (deleted.length) return;

  await requireConfirmed(userId);
  if (!(await targetExists(type, id))) throw new UserError("Not found.");
  await db.insert(follow).values({ userId, targetType: type, targetId: id });
  // Once per person, so following again and again doesn't fill someone's page.
  if (type === "user" && !(await toldAbout(id, userId))) {
    await notify({ userId: id, type: "new_follower", actorId: userId });
  }
}

/** Whether someone was told before that this person follows them. */
const toldAbout = async (userId: string, followerId: string) =>
  (await db.$count(
    notification,
    and(
      eq(notification.userId, userId),
      eq(notification.actorId, followerId),
      eq(notification.type, "new_follower"),
    ),
  )) > 0;

export async function followState(
  viewerId: string | undefined,
  type: FollowTarget,
  id: string,
) {
  const [[{ followers }], following] = await Promise.all([
    db
      .select({ followers: count() })
      .from(follow)
      .where(and(eq(follow.targetType, type), eq(follow.targetId, id))),
    viewerId
      ? db
          .select()
          .from(follow)
          .where(where(viewerId, type, id))
      : Promise.resolve([]),
  ]);
  return { followers, following: following.length > 0 };
}

/** Someone's public page is at /hive/<username>. */
export async function getPerson(username: string) {
  const [found] = await db
    .select({ id: user.id, name: user.name, username: user.username })
    .from(user)
    .where(eq(user.username, username.toLowerCase()));
  return found ?? null;
}
