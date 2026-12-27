import { isIP } from "node:net";
import {
  and,
  asc,
  count,
  countDistinct,
  desc,
  eq,
  inArray,
  isNotNull,
  isNull,
  min,
  or,
  sql,
} from "drizzle-orm";
import { db } from "@/db";
import {
  item,
  type LinkProblem,
  type ReportReason,
  report,
  siteCheck,
} from "@/db/schema";
import { readItem } from "./describing";
import { requireConfirmed } from "./email-confirmation";
import { isPublic, visibleTo } from "./feeds";
import { isHub } from "./hub";
import { use } from "./limits";
import {
  hostsOf,
  isUnder,
  notRefused,
  refuseItem,
  requireChecked,
} from "./sites";
import { addressesOf, canonicalUrl, domainOf } from "./urls";
import { UserError } from "./utils";

// Links people report as dangerous, or as not suitable for people under 18. A
// report only changes what its author sees: otherwise anyone could take down a
// site they dislike. A moderator decides whether to block it for everyone.

const own = (userId: string, itemId: string) =>
  and(eq(report.userId, userId), eq(report.itemId, itemId));

/** Reports a link you saved, or one that's public. */
export async function reportItem(
  userId: string,
  itemId: string,
  reason: ReportReason,
) {
  const [visible] = await db
    .select({ id: item.id })
    .from(item)
    .where(and(eq(item.id, itemId), visibleTo(userId)));
  if (!visible) throw new UserError("Item not found.");
  if ((await reportedAmong(userId, [itemId])).size) return;
  await use(userId, "report");
  await db
    .insert(report)
    .values({ userId, itemId, reason })
    .onConflictDoNothing();
}

/** Takes your report back. */
export async function withdrawReport(userId: string, itemId: string) {
  await db.delete(report).where(own(userId, itemId));
}

/** Which of these items you reported, and what for. */
export async function reportedAmong(userId: string, itemIds: string[]) {
  if (!itemIds.length) return new Map<string, ReportReason>();
  const rows = await db
    .select({ itemId: report.itemId, reason: report.reason })
    .from(report)
    .where(and(eq(report.userId, userId), inArray(report.itemId, itemIds)));
  return new Map(rows.map((r) => [r.itemId, r.reason]));
}

/**
 * Throws if you can't share the item: your email isn't confirmed, or the item is
 * dangerous or for adults, or you said so.
 */
export async function checkShareable(
  userId: string,
  target: typeof item.$inferSelect,
) {
  await requireConfirmed(userId);
  await refuseItem(target);
  await requireChecked(...hostsOf(target));
  // Not read yet, so see where it leads before everyone can open it.
  if (isHub() && !target.describedAt) await readItem(target);
  const reason = (await reportedAmong(userId, [target.id])).get(target.id);
  if (reason)
    throw new UserError(
      `You reported this link as ${reason === "adult" ? "not suitable for people under 18" : "dangerous"}, so you can't share it.`,
    );
}

/** In a query on reports and their items: what a moderator should look at. */
const waiting = () => and(isNull(report.reviewedAt), isPublic(), notRefused());

/**
 * Public links people reported, most reported first, once for each reason. Never
 * private ones.
 */
export function pendingReports() {
  return db
    .select({
      item: {
        id: item.id,
        title: item.title,
        url: item.url,
        domain: item.domain,
      },
      reason: report.reason,
      people: count(report.userId),
      since: min(report.createdAt),
      // How much a block would hide.
      onSite: sql<number>`(
        select count(distinct c.item_id) from contribution c
        join item i on i.id = c.item_id
        where ${isUnder(sql`i.domain`, item.domain)} and c.status = 'published'
      )`.mapWith(Number),
    })
    .from(report)
    .innerJoin(item, eq(report.itemId, item.id))
    .where(waiting())
    .groupBy(item.id, report.reason)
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
export async function dismissReports(itemId: string, reason: ReportReason) {
  await db
    .update(report)
    .set({ reviewedAt: new Date() })
    .where(
      and(
        eq(report.itemId, itemId),
        eq(report.reason, reason),
        isNull(report.reviewedAt),
      ),
    );
}

/** In a query on items: those on one of these sites, or under it. */
const onSites = (hosts: string[]) =>
  or(...hosts.map((host) => isUnder(item.domain, host)));

/**
 * Blocks a site for everyone, like one on the list, with all that's under it and
 * its other addresses. Returns those addresses.
 */
export async function blockSite(
  moderatorId: string,
  host: string,
  reason: LinkProblem,
) {
  const hosts = addressesOf(host);
  const block = {
    blockedAt: new Date(),
    blockedBy: moderatorId,
    blockedFor: reason,
  };
  await db.transaction(async (tx) => {
    await tx
      .insert(siteCheck)
      .values(
        hosts.map((name) => ({
          host: name,
          dangerous: false,
          // Not checked yet, so it still will be.
          checkedAt: new Date(0),
          ...block,
        })),
      )
      .onConflictDoUpdate({ target: siteCheck.host, set: block });
    await tx
      .update(report)
      .set({ reviewedAt: new Date() })
      .where(
        and(
          isNull(report.reviewedAt),
          inArray(
            report.itemId,
            tx.select({ id: item.id }).from(item).where(onSites(hosts)),
          ),
        ),
      );
  });
  return hosts;
}

/** Blocks the site of a link someone reported. */
export async function blockReportedSite(
  moderatorId: string,
  itemId: string,
  reason: ReportReason,
) {
  const [found] = await db
    .select({ host: item.domain })
    .from(item)
    .where(eq(item.id, itemId));
  if (!found) throw new UserError("Item not found.");
  await blockSite(moderatorId, found.host, reason);
}

/** The site in what a moderator typed: its name, or any link on it. */
function siteIn(typed: string) {
  const url = canonicalUrl(typed.trim());
  const host = url && domainOf(url);
  // Not "com", which would be every site under it.
  if (!host?.includes(".") || isIP(host))
    throw new UserError("Enter a site, such as example.com.");
  return host;
}

/** Doesn't allow a site here, whatever is on it. */
export const banSite = async (moderatorId: string, typed: string) =>
  blockSite(moderatorId, siteIn(typed), "banned");

export async function unblockSite(host: string) {
  await db
    .update(siteCheck)
    .set({ blockedAt: null, blockedBy: null })
    .where(inArray(siteCheck.host, addressesOf(host)));
}

/** Sites moderators blocked, newest first. */
export function blockedSites() {
  return db
    .select({
      host: siteCheck.host,
      blockedAt: siteCheck.blockedAt,
      blockedFor: siteCheck.blockedFor,
    })
    .from(siteCheck)
    .where(isNotNull(siteCheck.blockedAt))
    .orderBy(desc(siteCheck.blockedAt));
}

/** Marks one link as for adults, on a site that's fine otherwise. */
export async function blockLink(itemId: string) {
  await db
    .update(item)
    .set({ adultAt: new Date(), updatedAt: sql`${item.updatedAt}` })
    .where(eq(item.id, itemId));
  await dismissReports(itemId, "adult");
}

export async function unblockLink(itemId: string) {
  await db
    .update(item)
    .set({ adultAt: null, updatedAt: sql`${item.updatedAt}` })
    .where(eq(item.id, itemId));
}

/** Single links moderators blocked, newest first. */
export function blockedLinks() {
  return db
    .select({ id: item.id, url: item.url, adultAt: item.adultAt })
    .from(item)
    .where(isNotNull(item.adultAt))
    .orderBy(desc(item.adultAt));
}

/**
 * Lets people save and share a site that the list, or its own pages, wrongly say
 * is for adults. One that's dangerous stays refused.
 */
export async function allowSite(link: string) {
  const host = siteIn(link);
  const allowedAt = new Date();
  await db
    .insert(siteCheck)
    // Not checked yet, so it still will be.
    .values({ host, dangerous: false, checkedAt: new Date(0), allowedAt })
    .onConflictDoUpdate({
      target: siteCheck.host,
      set: {
        allowedAt,
        // It replaces a moderator's own block for the same reason.
        blockedAt: sql`case when ${siteCheck.blockedFor} <> 'adult' then ${siteCheck.blockedAt} end`,
      },
    });
  await db
    .update(item)
    .set({ labelledAdult: false, updatedAt: sql`${item.updatedAt}` })
    .where(
      and(
        item.labelledAdult,
        or(eq(item.domain, host), eq(item.leadsTo, host)),
      ),
    );
  return host;
}

/** Goes back to what the list says. */
export async function stopAllowing(host: string) {
  await db
    .update(siteCheck)
    .set({ allowedAt: null })
    .where(eq(siteCheck.host, host));
}

/** Sites moderators allowed, newest first. */
export function allowedSites() {
  return db
    .select({ host: siteCheck.host, allowedAt: siteCheck.allowedAt })
    .from(siteCheck)
    .where(isNotNull(siteCheck.allowedAt))
    .orderBy(desc(siteCheck.allowedAt));
}
