import { isIP } from "node:net";
import {
  and,
  eq,
  gt,
  inArray,
  isNotNull,
  isNull,
  not,
  notExists,
  or,
  type SQLWrapper,
  sql,
} from "drizzle-orm";
import { after } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { item, type LinkProblem, siteCheck } from "@/db/schema";
import { isHub } from "./hub";
import { publicUrl } from "./public-url";
import { domainOf, lineage } from "./urls";
import { UserError } from "./utils";

/*
 * Whether a link's site is known for malware or phishing, or is for adults. DNS
 * services that block such sites are asked for the site's address: they only
 * learn the site's name, never the full link or who saved it. No list has them
 * all, so a site that isn't on one is never called safe.
 *
 * A dangerous link can still be kept, unopened, by someone who insists. One for
 * adults can't be saved or shared at all, as people under 18 use the hub.
 */

const CLOUDFLARE = "https://security.cloudflare-dns.com/dns-query";
// Blocks what the one above does, and adult content.
const CLOUDFLARE_FAMILY = "https://family.cloudflare-dns.com/dns-query";
const TIMEOUT_MS = 3000;
const DAY = 24 * 60 * 60 * 1000;
// Sites asked about at once, and in one request unless it says otherwise, so it
// stays short.
const MAX_CHECKS = 20;

/** The service to ask, or null when checks are off. */
const filterUrl = () => {
  const setting = process.env.SITE_FILTER_URL || CLOUDFLARE;
  return setting === "off" ? null : setting;
};

/**
 * The service that also knows sites for adults, or null when that's off. It's on
 * for the hub, which is open to everyone. Your own instance is up to you.
 */
const adultFilterUrl = () => {
  const setting =
    process.env.ADULT_FILTER_URL || (isHub() ? CLOUDFLARE_FAMILY : "off");
  return setting === "off" ? null : setting;
};

/** What to tell people, and their assistants, about a dangerous site. */
export const dangerWarning = (host: string) =>
  `${host} was reported for malware or phishing. Don't open this link.`;

/** The warning on something in your library, if there's one. */
export const warningOn = (row: {
  danger: string | null;
  reported: LinkProblem | null;
}) =>
  row.danger
    ? dangerWarning(row.danger)
    : row.reported === "dangerous"
      ? "Reported as dangerous by the person who saved it. Don't open this link."
      : null;

/** Thrown instead of opening a link on a site like these, or one leading to it. */
export abstract class RefusedSite extends UserError {
  abstract readonly host: string;
}

export class DangerousSite extends RefusedSite {
  constructor(readonly host: string) {
    super(
      `${host} was reported for malware or phishing, so Kepthive didn't open this link.`,
    );
  }
}

/** What to call this Kepthive: kepthive.app on the hub. */
export function here() {
  const url = process.env.BETTER_AUTH_URL;
  return url && URL.canParse(url) ? new URL(url).host : "this Kepthive";
}

/** Also thrown instead of saving or sharing it. link: when it's only that one. */
export class AdultSite extends RefusedSite {
  constructor(
    readonly host: string,
    readonly link = false,
  ) {
    super(
      `${link ? "This link" : host} is for adults only, so it can't be saved or shared on Kepthive.`,
    );
  }
}

/** Thrown instead of saving or sharing what a moderator doesn't allow here. */
export class BannedSite extends RefusedSite {
  constructor(readonly host: string) {
    super(`${host} isn't allowed on ${here()}.`);
  }
}

/** Why a link can't be kept or shared at all, not even with a warning. */
export type Refusal = Exclude<LinkProblem, "dangerous">;

export const refusalOf = (host: string, why: Refusal) =>
  why === "adult" ? new AdultSite(host) : new BannedSite(host);

const answerSchema = z.object({
  // 0: found. 2: its own servers are broken. 3: there's no such site.
  Status: z.literal([0, 2, 3]),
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
    console.error("Couldn't check a site", error);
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

type SiteCheck = typeof siteCheck.$inferSelect;

/** Asks about one site. Null when nothing new is known. */
async function check(host: string, before?: SiteCheck) {
  const [filter, adultFilter] = [filterUrl(), adultFilterUrl()];
  const [dangerous, blocked] = await Promise.all([
    filter ? ask(filter, host) : false,
    adultFilter ? ask(adultFilter, host) : false,
  ]);
  // The adult filter blocks dangerous sites too, so alone it doesn't say why.
  if (dangerous === null) return null;
  if (blocked === null)
    // Half an answer: it's asked again next time.
    return {
      host,
      dangerous,
      adult: before?.adult ?? false,
      checkedAt: before?.checkedAt ?? new Date(0),
    };
  return {
    host,
    dangerous,
    adult: blocked && !dangerous,
    checkedAt: new Date(),
  };
}

/**
 * In a query on site checks: what's wrong with the site, or null. What a
 * moderator decided comes first, and counts with checks off.
 */
function problem() {
  const { blockedAt, blockedFor, dangerous, adult, allowedAt } = siteCheck;
  return sql<LinkProblem | null>`case
    when ${blockedAt} is not null then ${blockedFor}::text
    when ${dangerous} and ${filterUrl() !== null}::boolean then 'dangerous'
    when ${adult} and ${allowedAt} is null and ${adultFilterUrl() !== null}::boolean then 'adult'
  end`;
}

type Hosts = (string | null | undefined)[];

const unique = (hosts: Hosts) => [...new Set(hosts.filter((h) => h != null))];

/** What's wrong with sites, by name. Those that are fine aren't in it. */
export type Problems = Map<string, LinkProblem>;

/** What was wrong with these sites when last checked. Asks no one. */
export async function problemsAmong(hosts: Hosts): Promise<Problems> {
  const wanted = unique(hosts);
  if (!wanted.length) return new Map();
  const rows = await db
    .select({
      host: siteCheck.host,
      problem: problem(),
      blocked: isNotNull(siteCheck.blockedAt).mapWith(Boolean),
    })
    .from(siteCheck)
    .where(inArray(siteCheck.host, [...new Set(wanted.flatMap(lineage))]));
  const known = new Map(rows.map((row) => [row.host, row]));
  return new Map(
    wanted.flatMap((host) => {
      // A moderator's block covers everything under the site.
      const block = lineage(host).find((name) => known.get(name)?.blocked);
      const found = known.get(block ?? host)?.problem;
      return found ? [[host, found] as const] : [];
    }),
  );
}

/**
 * Checks sites that weren't checked in the last day, up to max of them, and
 * returns what's wrong with any. If a service can't be reached, what it said
 * before still counts, and a new site is let through: saving shouldn't stop
 * when it's down. What comes from elsewhere or goes public asks uncheckedAmong
 * too.
 */
export async function checkSites(
  hosts: Hosts,
  max = MAX_CHECKS,
): Promise<Problems> {
  const wanted = unique(hosts).filter(canAsk);
  if (!(filterUrl() || adultFilterUrl()) || !wanted.length)
    return problemsAmong(hosts);

  const rows = await db
    .select()
    .from(siteCheck)
    .where(inArray(siteCheck.host, wanted));
  const known = new Map(rows.map((row) => [row.host, row]));
  const at = (host: string) => known.get(host)?.checkedAt.getTime() ?? 0;
  const due = wanted
    .filter((host) => Date.now() - at(host) >= DAY)
    // New sites first, then those checked longest ago.
    .sort((a, b) => at(a) - at(b))
    .slice(0, max);
  for (let i = 0; i < due.length; i += MAX_CHECKS) {
    const answers = await Promise.all(
      due.slice(i, i + MAX_CHECKS).map((host) => check(host, known.get(host))),
    );
    const checked = answers.filter((answer) => answer !== null);
    if (!checked.length) break;
    await db
      .insert(siteCheck)
      .values(checked)
      .onConflictDoUpdate({
        target: siteCheck.host,
        set: {
          dangerous: sql`excluded.dangerous`,
          adult: sql`excluded.adult`,
          checkedAt: sql`excluded.checked_at`,
        },
      });
    // A service is down: don't wait for it again and again.
    if (checked.every((c) => Date.now() - c.checkedAt.getTime() >= DAY)) break;
  }
  return problemsAmong(hosts);
}

/**
 * Which of these sites no service has answered for yet, where sites for adults
 * are refused. Addresses that can't be asked about aren't in it.
 */
async function uncheckedAmong(hosts: Hosts) {
  const wanted = unique(hosts).filter(canAsk);
  if (!adultFilterUrl() || !wanted.length) return new Set<string>();
  const rows = await db
    .select({ host: siteCheck.host })
    .from(siteCheck)
    .where(
      and(
        inArray(siteCheck.host, wanted),
        gt(siteCheck.checkedAt, new Date(0)),
      ),
    );
  const checked = new Set(rows.map((r) => r.host));
  return new Set(wanted.filter((host) => !checked.has(host)));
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

/** Throws if one of these sites is dangerous, for adults or not allowed. */
export async function refuseSites(...hosts: Hosts) {
  const problems = [...(await checkSites(hosts, hosts.length))];
  const [host] = problems.find(([, p]) => p === "dangerous") ?? [];
  if (host) throw new DangerousSite(host);
  for (const [name, why] of problems)
    if (why !== "dangerous") throw refusalOf(name, why);
}

/** Thrown when a site must be checked first, and the service can't be reached. */
export class UncheckedSite extends UserError {
  constructor(host: string) {
    super(`Couldn't check ${host} just now. Try again in a few minutes.`);
  }
}

/** For what goes public: also throws if one of these sites couldn't be checked. */
export async function requireChecked(...hosts: Hosts) {
  await refuseSites(...hosts);
  const [unchecked] = await uncheckedAmong(hosts);
  if (unchecked) throw new UncheckedSite(unchecked);
}

/**
 * For a page that labels itself as for adults: throws where those are refused,
 * unless a moderator allowed its site.
 */
export async function refuseLabelled(host: string) {
  if (!adultFilterUrl()) return;
  const [allowed] = await db
    .select({ host: siteCheck.host })
    .from(siteCheck)
    .where(and(eq(siteCheck.host, host), isNotNull(siteCheck.allowedAt)));
  if (!allowed) throw new AdultSite(host, true);
}

type Checkable = Pick<
  typeof item.$inferSelect,
  "url" | "domain" | "leadsTo" | "adultAt" | "labelledAdult"
>;

/** Whether this one link is for adults: a moderator, or its own page, said so. */
export const isAdult = (target: Pick<Checkable, "adultAt" | "labelledAdult">) =>
  target.adultAt !== null || target.labelledAdult;

/** Throws if an item, or its site, is dangerous, for adults or not allowed. */
export async function refuseItem(target: Checkable) {
  if (isAdult(target)) throw new AdultSite(target.domain, true);
  await refuseSites(...hostsOf(target));
}

/** Throws if an item can't be kept, as far as is known. Asks no one. */
export async function refuseUnkeepable(itemId: string) {
  const [found] = await db.select().from(item).where(eq(item.id, itemId));
  if (!found) throw new UserError("Item not found.");
  if (isAdult(found)) throw new AdultSite(found.domain, true);
  const refused = refusedIn(await problemsAmong(hostsOf(found)), found);
  if (refused) throw refusalOf(refused.host, refused.why);
}

/**
 * Checks the sites of all these links. refused: the links that can't be kept, and
 * why, also from what's known about the links themselves. unchecked: those on a site
 * the service hasn't answered for.
 */
export async function vetLinks(urls: string[]) {
  const hosts = urls.map(domainOf);
  const problems = await checkSites(hosts, hosts.length);
  const unanswered = await uncheckedAmong(hosts);
  const known = await db
    .select({
      url: item.url,
      leadsTo: item.leadsTo,
      adultAt: item.adultAt,
      labelledAdult: item.labelledAdult,
    })
    .from(item)
    .where(
      and(
        inArray(item.url, urls),
        or(
          isNotNull(item.adultAt),
          item.labelledAdult,
          isNotNull(item.leadsTo),
        ),
      ),
    );
  const behind = await problemsAmong(known.map((k) => k.leadsTo));
  const refused = new Map<string, Refusal>();
  for (const link of known) {
    const why = refusedIn(behind, link)?.why;
    if (why || isAdult(link)) refused.set(link.url, why ?? "adult");
  }
  for (const url of urls) {
    const why = problems.get(domainOf(url));
    if (why && why !== "dangerous") refused.set(url, why);
  }
  const unchecked = new Set(
    urls.filter((url) => !refused.has(url) && unanswered.has(domainOf(url))),
  );
  return { refused, unchecked };
}

/** The sites behind an item or draft: its own, and one it was seen to lead to. */
export const hostsOf = (thing: {
  url: string | null;
  leadsTo: string | null;
}) => (thing.url ? [domainOf(thing.url), thing.leadsTo] : []);

type Thing = Parameters<typeof hostsOf>[0];

/** The dangerous site behind an item or draft, if any. */
export const dangerIn = (problems: Problems, thing: Thing) =>
  hostsOf(thing).find((host) => host && problems.get(host) === "dangerous") ??
  null;

/** The site behind an item or draft that can't be kept, if any, and why. */
export function refusedIn(problems: Problems, thing: Thing) {
  for (const host of hostsOf(thing)) {
    const why = host && problems.get(host);
    if (why && why !== "dangerous") return { host, why };
  }
  return null;
}

/** In a query on hosts: those under a site, or the site itself. */
export const isUnder = (host: SQLWrapper, site: SQLWrapper | string) =>
  sql`(${host} = ${site} or right(${host}, length(${site}) + 1) = '.' || ${site})`;

/**
 * In a query on items: leaves out those for adults, and those on, or leading to,
 * a site that's dangerous, for adults or not allowed.
 */
export function notRefused() {
  const { host, blockedAt } = siteCheck;
  return and(
    isNull(item.adultAt),
    not(item.labelledAdult),
    notExists(
      db
        .select({ one: sql`1` })
        .from(siteCheck)
        .where(
          and(
            sql`${problem()} is not null`,
            sql`${host} in (${item.domain}, ${item.leadsTo})`,
          ),
        ),
    ),
    // Under a site a moderator blocked.
    notExists(
      db
        .select({ one: sql`1` })
        .from(siteCheck)
        .where(
          and(
            isNotNull(blockedAt),
            or(isUnder(item.domain, host), isUnder(item.leadsTo, host)),
          ),
        ),
    ),
  );
}
