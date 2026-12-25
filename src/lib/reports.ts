import {
  and,
  asc,
  count,
  countDistinct,
  desc,
  eq,
  exists,
  inArray,
  isNotNull,
  isNull,
  min,
  or,
  sql,
} from "drizzle-orm";
import { db } from "@/db";
import { contribution, item, report, save, siteCheck } from "@/db/schema";
import { use } from "./limits";
import { hostsOf, notDangerous, refuseDangerous } from "./sites";
import { UserError } from "./utils";

// Links people report as dangerous. A report only changes what its author sees:
// otherwise anyone could take down a site they dislike. A moderator decides
// whether to block the site for everyone.

/** In a query on items: those someone shared publicly. */
const isPublic = () =>
  exists(
    db
      .select({ one: sql`1` })
      .from(contribution)
      .where(
        and(
          eq(contribution.itemId, item.id),
          eq(contribution.status, "published"),
        ),
      ),
  );

const own = (userId: string, itemId: string) =>
  and(eq(report.userId, userId), eq(report.itemId, itemId));

/** Reports a link you saved, or one that's public. */
export async function reportItem(userId: string, itemId: string) {
  const [visible] = await db
    .select({ id: item.id })
    .from(item)
    .leftJoin(save, and(eq(save.itemId, item.id), eq(save.userId, userId)))
    .where(and(eq(item.id, itemId), or(isNotNull(save.id), isPublic())));
  if (!visible) throw new UserError("Item not found.");
  if ((await reportedAmong(userId, [itemId])).size) return;
  await use(userId, "report");
  await db.insert(report).values({ userId, itemId }).onConflictDoNothing();
}

/** Takes your report back. */
export async function withdrawReport(userId: string, itemId: string) {
  await db.delete(report).where(own(userId, itemId));
}

/** Which of these items you reported. */
export async function reportedAmong(userId: string, itemIds: string[]) {
  if (!itemIds.length) return new Set<string>();
  const rows = await db
    .select({ itemId: report.itemId })
    .from(report)
    .where(and(eq(report.userId, userId), inArray(report.itemId, itemIds)));
  return new Set(rows.map((r) => r.itemId));
}

/** Throws if the item can't be shared: it's dangerous, or you said it is. */
export async function checkShareable(
  userId: string,
  target: typeof item.$inferSelect,
) {
  await refuseDangerous(...hostsOf(target));
  if ((await reportedAmong(userId, [target.id])).size)
    throw new UserError(
      "You reported this link as dangerous, so you can't share it.",
    );
}

/** In a query on reports and their items: what a moderator should look at. */
const waiting = () =>
  and(isNull(report.reviewedAt), isPublic(), notDangerous());

/** Public links people reported, most reported first. Never private ones. */
export function pendingReports() {
  return db
    .select({
      item: {
        id: item.id,
        title: item.title,
        url: item.url,
        domain: item.domain,
      },
      people: count(report.userId),
      since: min(report.createdAt),
      // How much a block would hide.
      onSite: sql<number>`(
        select count(distinct c.item_id) from contribution c
        join item i on i.id = c.item_id
        where i.domain = ${item.domain} and c.status = 'published'
      )`.mapWith(Number),
    })
    .from(report)
    .innerJoin(item, eq(report.itemId, item.id))
    .where(waiting())
    .groupBy(item.id)
    .orderBy(desc(count(report.userId)), asc(min(report.createdAt)))
    .limit(50);
}

export async function countReports() {
  const [row] = await db
    .select({ links: countDistinct(report.itemId) })
    .from(report)
    .innerJoin(item, eq(report.itemId, item.id))
    .where(waiting());
  return row.links;
}

/** Leaves the site as it is. The people who reported the link keep their warning. */
export async function dismissReports(itemId: string) {
  await db
    .update(report)
    .set({ reviewedAt: new Date() })
    .where(and(eq(report.itemId, itemId), isNull(report.reviewedAt)));
}

/** Blocks a reported link's site for everyone, like one on the list. */
export async function blockSite(moderatorId: string, itemId: string) {
  const [found] = await db
    .select({ host: item.domain })
    .from(item)
    .where(eq(item.id, itemId));
  if (!found) throw new UserError("Item not found.");
  const { host } = found;
  const block = { blockedAt: new Date(), blockedBy: moderatorId };
  await db.transaction(async (tx) => {
    await tx
      .insert(siteCheck)
      // Not checked yet, so it still will be.
      .values({ host, dangerous: false, checkedAt: new Date(0), ...block })
      .onConflictDoUpdate({ target: siteCheck.host, set: block });
    await tx
      .update(report)
      .set({ reviewedAt: new Date() })
      .where(
        and(
          isNull(report.reviewedAt),
          inArray(
            report.itemId,
            tx.select({ id: item.id }).from(item).where(eq(item.domain, host)),
          ),
        ),
      );
  });
}

export async function unblockSite(host: string) {
  await db
    .update(siteCheck)
    .set({ blockedAt: null, blockedBy: null })
    .where(eq(siteCheck.host, host));
}

/** Sites moderators blocked, newest first. */
export function blockedSites() {
  return db
    .select({ host: siteCheck.host, blockedAt: siteCheck.blockedAt })
    .from(siteCheck)
    .where(isNotNull(siteCheck.blockedAt))
    .orderBy(desc(siteCheck.blockedAt));
}
