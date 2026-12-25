import { isIP } from "node:net";
import { and, inArray, isNotNull, notExists, or, sql } from "drizzle-orm";
import { after } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { item, siteCheck } from "@/db/schema";
import { publicUrl } from "./public-url";
import { domainOf } from "./urls";
import { UserError } from "./utils";

/*
 * Whether a link's site is known for malware or phishing. A DNS service that
 * blocks such sites is asked for the site's address: it only learns the site's
 * name, never the full link or who saved it. No list has them all, so a site
 * that isn't on it is never called safe.
 */

const CLOUDFLARE = "https://security.cloudflare-dns.com/dns-query";
const TIMEOUT_MS = 3000;
const DAY = 24 * 60 * 60 * 1000;
// Sites asked about at once, so one request stays short.
const MAX_CHECKS = 20;

/** The service to ask, or null when checks are off. */
const filterUrl = () => {
  const setting = process.env.SITE_FILTER_URL || CLOUDFLARE;
  return setting === "off" ? null : setting;
};

/** What to tell people, and their assistants, about a dangerous site. */
export const dangerWarning = (host: string) =>
  `${host} was reported for malware or phishing. Don't open this link.`;

/** The warning on something in your library, if there's one. */
export const warningOn = (row: { danger: string | null; reported: boolean }) =>
  row.danger
    ? dangerWarning(row.danger)
    : row.reported
      ? "Reported as dangerous by the person who saved it. Don't open this link."
      : null;

/** Thrown instead of opening a link on a dangerous site, or one leading to it. */
export class DangerousSite extends UserError {
  constructor(readonly host: string) {
    super(
      `${host} was reported for malware or phishing, so Kepthive didn't open this link.`,
    );
  }
}

const answerSchema = z.object({
  // 0: found. 3: there's no such site.
  Status: z.union([z.literal(0), z.literal(3)]),
  Answer: z.array(z.object({ data: z.string() })).default([]),
});

/** Asks the service about one site. Null when it can't say. */
async function ask(filter: string, host: string): Promise<boolean | null> {
  try {
    const url = new URL(filter);
    url.searchParams.set("name", host);
    url.searchParams.set("type", "A");
    const response = await fetch(url, {
      headers: { accept: "application/dns-json" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`It answered ${response.status}`);
    const { Answer } = answerSchema.parse(await response.json());
    // Blocked sites get this address, which leads nowhere.
    return Answer.some(({ data }) => data === "0.0.0.0");
  } catch (error) {
    console.error("Couldn't check a site for malware and phishing", error);
    return null;
  }
}

/** Private names, e.g. a server at home, are never sent, and IPs can't be. */
function canAsk(host: string) {
  try {
    publicUrl(new URL(`https://${host}`));
    return host.includes(".") && !isIP(host);
  } catch {
    return false;
  }
}

/** In a query on site checks: the dangerous ones. A block counts with checks off. */
const flagged = () =>
  or(
    isNotNull(siteCheck.blockedAt),
    filterUrl() ? siteCheck.dangerous : undefined,
  );

type Hosts = (string | null | undefined)[];

const unique = (hosts: Hosts) => [...new Set(hosts.filter((h) => h != null))];

/** Which of these sites are blocked, or were dangerous when last checked. Asks no one. */
export async function dangerousAmong(hosts: Hosts): Promise<Set<string>> {
  const wanted = unique(hosts);
  if (!wanted.length) return new Set();
  const rows = await db
    .select({ host: siteCheck.host })
    .from(siteCheck)
    .where(and(flagged(), inArray(siteCheck.host, wanted)));
  return new Set(rows.map((r) => r.host));
}

/**
 * Checks sites that weren't checked in the last day, and returns the dangerous
 * ones. If the service can't be reached, what it said before still counts, and
 * a new site is let through: saving shouldn't stop when it's down.
 */
export async function checkSites(hosts: Hosts): Promise<Set<string>> {
  const filter = filterUrl();
  const wanted = unique(hosts).filter(canAsk);
  if (!filter || !wanted.length) return dangerousAmong(hosts);

  const known = await db
    .select()
    .from(siteCheck)
    .where(inArray(siteCheck.host, wanted));
  const lastCheck = new Map(known.map((k) => [k.host, k.checkedAt.getTime()]));
  const at = (host: string) => lastCheck.get(host) ?? 0;
  const answers = await Promise.all(
    wanted
      .filter((host) => Date.now() - at(host) >= DAY)
      // New sites first, then those checked longest ago.
      .sort((a, b) => at(a) - at(b))
      .slice(0, MAX_CHECKS)
      .map(async (host) => ({ host, dangerous: await ask(filter, host) })),
  );
  const checked = answers.flatMap(({ host, dangerous }) =>
    dangerous === null ? [] : [{ host, dangerous, checkedAt: new Date() }],
  );
  if (checked.length) {
    await db
      .insert(siteCheck)
      .values(checked)
      .onConflictDoUpdate({
        target: siteCheck.host,
        set: {
          dangerous: sql`excluded.dangerous`,
          checkedAt: sql`excluded.checked_at`,
        },
      });
  }
  return dangerousAmong(hosts);
}

/** Checks the sites on a page after it's sent, as good ones get hacked. */
export function checkLater(hosts: Hosts) {
  after(async () => {
    try {
      await checkSites(hosts);
    } catch (error) {
      console.error("Checking sites failed", error);
    }
  });
}

/** Throws if one of these sites is dangerous. */
export async function refuseDangerous(...hosts: Hosts) {
  const [host] = await checkSites(hosts);
  if (host) throw new DangerousSite(host);
}

/** The sites behind an item or draft: its own, and one it was seen to lead to. */
export const hostsOf = (thing: {
  url: string | null;
  leadsTo: string | null;
}) => (thing.url ? [domainOf(thing.url), thing.leadsTo] : []);

/** The dangerous site behind an item or draft, if any. */
export const dangerIn = (
  dangerous: Set<string>,
  thing: Parameters<typeof hostsOf>[0],
) => hostsOf(thing).find((host) => host && dangerous.has(host)) ?? null;

/** In a query on items: leaves out those on, or leading to, a dangerous site. */
export function notDangerous() {
  return notExists(
    db
      .select({ one: sql`1` })
      .from(siteCheck)
      .where(
        and(
          flagged(),
          sql`${siteCheck.host} in (${item.domain}, ${item.leadsTo})`,
        ),
      ),
  );
}
