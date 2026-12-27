import { beforeEach, expect, test, vi } from "vitest";
import { contributeAction, saveAction } from "@/app/actions";
import { db } from "@/db";
import { contribution, item, syncTarget, user } from "@/db/schema";
import { latestFeed } from "./feeds";
import { reportItem } from "./reports";

// What happens after Ana saves a link: she's asked whether to share it, and it
// stays private unless she does.

const LINK = "https://tool.example/";
const HUB = "https://kepthive.app";

vi.mock("./auth", () => ({ getUser: async () => ({ id: "ana" }) }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/server", () => ({ after: () => {} }));
vi.mock("./pages", async (original) => ({
  ...(await original<typeof import("./pages")>()),
  readPage: async () => null,
}));
vi.stubEnv("LIMITS", "off");
vi.stubEnv("AI_PROVIDER", "none");
vi.stubEnv("SITE_FILTER_URL", "off");
vi.stubEnv("ADULT_FILTER_URL", "off");

function formWith(fields: Record<string, string>) {
  const form = new FormData();
  for (const [name, value] of Object.entries(fields)) form.set(name, value);
  return form;
}

const saveLink = (text = "") => saveAction({}, formWith({ url: LINK, text }));

async function savedItem() {
  const [{ id }] = await db.select({ id: item.id }).from(item);
  return id;
}

beforeEach(async () => {
  vi.stubEnv("BETTER_AUTH_URL", HUB);
  for (const table of [item, user]) await db.delete(table);
  await db.insert(user).values({
    id: "ana",
    name: "Ana",
    username: "ana",
    email: "ana@example.com",
  });
});

test("saving asks about sharing, and shares nothing by itself", async () => {
  const { message, shareOffer } = await saveLink("my private note");
  expect(message).toMatch(/^Saved /);
  expect(shareOffer).toEqual({ itemId: await savedItem(), hub: null });
  expect(await latestFeed()).toEqual([]);
});

test("saying yes shares the reason, not the private note", async () => {
  await saveLink("my private note");
  const answer = formWith({ kind: "pick", body: "Saves me an hour a week" });
  expect(await contributeAction(await savedItem(), {}, answer)).toEqual({
    message: "Shared.",
  });
  expect(await db.select().from(contribution)).toMatchObject([
    { kind: "pick", body: "Saves me an hour a week" },
  ]);
  expect(JSON.stringify(await latestFeed())).not.toContain("private note");
});

test("it doesn't ask again about a link you shared", async () => {
  await saveLink();
  await contributeAction(await savedItem(), {}, formWith({ kind: "pick" }));
  expect((await saveLink()).shareOffer).toBeUndefined();
});

test("it doesn't ask about a link you reported", async () => {
  await saveLink();
  await reportItem("ana", await savedItem(), "dangerous");
  expect((await saveLink()).shareOffer).toBeUndefined();
});

test("your own Kepthive asks only once it's connected to the hub", async () => {
  vi.stubEnv("BETTER_AUTH_URL", "https://my.example");
  expect((await saveLink()).shareOffer).toBeUndefined();

  await db.insert(syncTarget).values({ userId: "ana", url: HUB, key: "key" });
  expect((await saveLink()).shareOffer).toEqual({
    itemId: await savedItem(),
    hub: "kepthive.app",
  });
});
