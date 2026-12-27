import { eq } from "drizzle-orm";
import { beforeEach, expect, test, vi } from "vitest";
import { reviewReportAction, unblockSiteAction } from "@/app/actions";
import { db } from "@/db";
import { category, item, report, save, siteCheck, user } from "@/db/schema";
import { latestFeed } from "./feeds";
import { keptSection, listKept } from "./library";
import {
  blockedSites,
  blockReportedSite,
  countReports,
  dismissReports,
  pendingReports,
  reportItem,
  unblockSite,
  withdrawReport,
} from "./reports";
import { share } from "./sharing";
import { checkSites } from "./sites";

// Who a report changes something for. Ana reports links, Ben shares them, and
// Mo is the moderator.

const signedIn = vi.hoisted(() => ({ id: "ana", role: "user" }));
vi.mock("./auth", () => ({
  getUser: async () => signedIn,
  isModerator: (someone: { role: string }) => someone.role === "moderator",
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

// This is the hub, so sharing stays here, and no site is on the list.
vi.stubEnv("BETTER_AUTH_URL", "https://kepthive.app");
vi.stubEnv("LIMITS", "off");
vi.stubGlobal("fetch", async () =>
  Response.json({ Status: 0, Answer: [{ data: "192.0.2.1" }] }),
);

async function addItem(url: string) {
  const [other] = await db
    .select({ id: category.id })
    .from(category)
    .where(eq(category.slug, "other"));
  const [{ id }] = await db
    .insert(item)
    .values({
      url,
      domain: new URL(url).hostname,
      type: "tool",
      title: url,
      summary: "",
      categoryId: other.id,
    })
    .returning();
  return id;
}

const saveFor = (userId: string, itemId: string) =>
  db.insert(save).values({ userId, itemId });

const publicUrls = async () =>
  (await latestFeed()).map((entry) => entry.item.url).sort();

const SCAM = "https://scam.example/a";

beforeEach(async () => {
  Object.assign(signedIn, { id: "ana", role: "user" });
  for (const table of [siteCheck, item, user]) await db.delete(table);
  await db.insert(user).values(
    ["ana", "ben", "mo"].map((id) => ({
      id,
      name: id,
      username: id,
      email: `${id}@example.com`,
    })),
  );
});

test("a report warns only the person who made it, and stops them sharing", async () => {
  const id = await addItem(SCAM);
  await share("ben", id, { kind: "pick" });
  await saveFor("ana", id);
  await reportItem("ana", id, "dangerous");

  const [mine] = await listKept("ana");
  expect(mine).toMatchObject({ row: { reported: "dangerous", danger: null } });
  expect(keptSection(mine)).toContain("Don't open this link");
  await expect(share("ana", id, { kind: "pick" })).rejects.toThrow(
    "You reported this link",
  );

  expect(await listKept("ben")).toMatchObject([{ row: { reported: null } }]);
  expect(await publicUrls()).toEqual([SCAM]);
});

test("taking a report back removes the warning and lets you share", async () => {
  const id = await addItem(SCAM);
  await saveFor("ana", id);
  await reportItem("ana", id, "dangerous");
  await withdrawReport("ana", id);

  expect(await listKept("ana")).toMatchObject([{ row: { reported: null } }]);
  await share("ana", id, { kind: "pick" });
  expect(await publicUrls()).toEqual([SCAM]);
});

test("moderators see reports of public links, never of private ones", async () => {
  const shared = await addItem(SCAM);
  await share("ben", shared, { kind: "pick" });
  const secret = await addItem("https://private.example/diary");
  await saveFor("ana", secret);
  await reportItem("ana", shared, "dangerous");
  await reportItem("ben", shared, "dangerous");
  await reportItem("ana", secret, "dangerous");

  expect(await pendingReports()).toMatchObject([
    { item: { id: shared }, people: 2, onSite: 1 },
  ]);
  expect(await countReports()).toBe(1);
});

test("someone else's private link can't be reported", async () => {
  const id = await addItem("https://private.example/diary");
  await saveFor("ben", id);
  await expect(reportItem("ana", id, "dangerous")).rejects.toThrow(
    "Item not found",
  );
  expect(await db.select().from(report)).toEqual([]);
});

test("blocking hides the whole site for everyone, until it's unblocked", async () => {
  const ids = await Promise.all(
    [SCAM, "https://scam.example/b", "https://fine.example/"].map(addItem),
  );
  for (const id of ids) await share("ben", id, { kind: "pick" });
  await reportItem("ana", ids[0], "dangerous");
  await blockReportedSite("mo", ids[0], "dangerous");

  expect(await publicUrls()).toEqual(["https://fine.example/"]);
  expect(await countReports()).toBe(0);
  expect(await blockedSites()).toMatchObject([{ host: "scam.example" }]);
  const danger = (await listKept("ben")).map((entry) =>
    "row" in entry ? entry.row.danger : null,
  );
  expect(danger.filter(Boolean)).toEqual(["scam.example", "scam.example"]);

  await unblockSite("scam.example");
  expect(await publicUrls()).toHaveLength(3);
  // It was reviewed, so it doesn't come back to the list.
  expect(await countReports()).toBe(0);
});

test("a block stays when the list says the site is fine, or checks are off", async () => {
  const id = await addItem(SCAM);
  await share("ben", id, { kind: "pick" });
  await blockReportedSite("mo", id, "dangerous");

  // Asks the list again: the block doesn't count as a check.
  await db.update(siteCheck).set({ checkedAt: new Date(0) });
  expect(await checkSites(["scam.example"])).toEqual(
    new Map([["scam.example", "dangerous"]]),
  );
  vi.stubEnv("SITE_FILTER_URL", "off");
  try {
    expect(await checkSites(["scam.example"])).toEqual(
      new Map([["scam.example", "dangerous"]]),
    );
    expect(await publicUrls()).toEqual([]);
  } finally {
    vi.stubEnv("SITE_FILTER_URL", undefined);
  }
});

test("dismissing leaves the site public, and a new report brings it back", async () => {
  const id = await addItem(SCAM);
  await share("ben", id, { kind: "pick" });
  await reportItem("ana", id, "dangerous");
  await dismissReports(id, "dangerous");
  expect(await countReports()).toBe(0);
  expect(await publicUrls()).toEqual([SCAM]);

  await reportItem("mo", id, "dangerous");
  expect(await pendingReports()).toMatchObject([{ people: 1 }]);
});

test("only moderators can block and unblock", async () => {
  const id = await addItem(SCAM);
  await share("ben", id, { kind: "pick" });
  await expect(
    reviewReportAction(id, "dangerous", "block site"),
  ).rejects.toThrow();
  expect(await blockedSites()).toEqual([]);

  Object.assign(signedIn, { id: "mo", role: "moderator" });
  await reviewReportAction(id, "dangerous", "block site");
  expect(await blockedSites()).toHaveLength(1);

  Object.assign(signedIn, { id: "ana", role: "user" });
  await expect(unblockSiteAction("scam.example")).rejects.toThrow();
  expect(await blockedSites()).toHaveLength(1);
});
