import { and, desc, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { category, item, notification, user } from "@/db/schema";

type NewNotification = typeof notification.$inferInsert;

export async function notify(...rows: NewNotification[]) {
  if (rows.length) await db.insert(notification).values(rows);
}

export async function listNotifications(userId: string) {
  return db
    .select({
      notification,
      actor: { name: user.name, username: user.username },
      item: { id: item.id, title: item.title },
      category: { slug: category.slug, name: category.name },
    })
    .from(notification)
    .leftJoin(user, eq(notification.actorId, user.id))
    .leftJoin(item, eq(notification.itemId, item.id))
    .leftJoin(category, eq(notification.categoryId, category.id))
    .where(eq(notification.userId, userId))
    .orderBy(desc(notification.createdAt))
    .limit(50);
}

export async function markAllRead(userId: string) {
  await db
    .update(notification)
    .set({ readAt: new Date() })
    .where(and(eq(notification.userId, userId), isNull(notification.readAt)));
}
