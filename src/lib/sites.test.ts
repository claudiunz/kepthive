import { Readable } from "node:stream";
import { eq } from "drizzle-orm";
import { beforeEach, expect, test, vi } from "vitest";
import { db } from "@/db";
import { contribution, draft, item, save, siteCheck, user } from "@/db/schema";
import { describeItem, itemForLink } from "./describing";
import {
  addDrafts,
  listDrafts,
  moveToLibrary,
  saveLink,
  saveOrDraft,
} from "./drafts";
import { getItem, latestFeed, searchItems } from "./feeds";
import { keptSection, listKept } from "./library";
import { createSave } from "./saves";
import { share } from "./sharing";
import { checkSites, DangerousSite } from "./sites";

// What Kepthive does with a link to a dangerous site. The sites and the service
// that knows the dangerous ones are made up, so nothing leaves the test.

const web = vi.hoisted(() => ({
  // Sites the service blocks, those it was asked about, and pages opened.
  blocked: new Set<string>(),
  asked: [] as string[],
  opened: [] as string[],
  redirects: new Map<string, string>(),
  serviceDown: false,
}));

vi.mock("node:https", () => ({
  get: (url: URL, _: object, done: (page: Readable) => void) => {
    web.opened.push(url.href);
    const location = web.redirects.get(url.href);
    done(
      Object.assign(Readable.from([Buffer.from("<title>A page</title>")]), {
        statusCode: location ? 302 : 200,
        headers: { "content-type": "text/html", location },
      }),
    );
    return { on: () => {} };
  },
}));

vi.stubGlobal("fetch", async (input: URL) => {
  if (web.serviceDown) throw new Error("Unreachable");
  const host = input.searchParams.get("name") ?? "";
  web.asked.push(host);
  const data = web.blocked.has(host) ? "0.0.0.0" : "192.0.2.1";
  return Response.json({ Status: 0, Answer: [{ data }] });
});

// This is the hub, so sharing stays here.
vi.stubEnv("BETTER_AUTH_URL", "https://kepthive.app");
// Sites for adults have their own tests (adult.test.ts).
vi.stubEnv("ADULT_FILTER_URL", "off");
vi.stubEnv("LIMITS", "off");
vi.stubEnv("AI_PROVIDER", "none");

const ME = "ana";
const BAD = "https://bad.example/offer";

const kept = () =>
  db
    .select({ save, item })
    .from(save)
    .innerJoin(item, eq(save.itemId, item.id));

/** As if every site was last checked two days ago. */
const daysPass = () =>
  db
    .update(siteCheck)
    .set({ checkedAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000) });

function formWith(fields: Record<string, string>) {
  const form = new FormData();
  for (const [name, value] of Object.entries(fields)) form.set(name, value);
  return form;
}

beforeEach(async () => {
  web.blocked = new Set(["bad.example"]);
  web.asked = [];
  web.opened = [];
  web.redirects.clear();
  web.serviceDown = false;
  for (const table of [siteCheck, draft, item, user]) await db.delete(table);
  await db
    .insert(user)
    .values({ id: ME, name: ME, username: ME, email: "ana@example.com" });
});

test("a dangerous link waits in Drafts with a warning, unopened", async () => {
  await expect(
    saveOrDraft(ME, { url: BAD, text: "From a friend" }, null),
  ).rejects.toThrow("It's in your nectar");

  expect(web.opened).toEqual([]);
  expect(await kept()).toEqual([]);
  expect(await listDrafts(ME)).toMatchObject([
    { link: BAD, note: "From a friend", danger: "bad.example" },
  ]);
});

test("a link that redirects to a dangerous site stops before it", async () => {
  web.redirects.set("https://short.example/x", BAD);
  await addDrafts(ME, formWith({ url: "https://short.example/x" }));
  const [waiting] = await listDrafts(ME);
  expect(waiting.danger).toBeNull();

  await expect(moveToLibrary(ME, waiting.id, null)).rejects.toThrow(
    DangerousSite,
  );
  expect(web.opened).toEqual(["https://short.example/x"]);
  expect(await listDrafts(ME)).toMatchObject([{ danger: "bad.example" }]);
});

test("moving it to the library anyway saves it unopened, still with the warning", async () => {
  await addDrafts(ME, formWith({ url: BAD, text: "It's my own site" }));
  const [waiting] = await listDrafts(ME);
  await moveToLibrary(ME, waiting.id, null, true);

  expect(await listDrafts(ME)).toEqual([]);
  const [entry] = await listKept(ME);
  expect(entry).toMatchObject({
    row: { danger: "bad.example", save: { note: "It's my own site" } },
  });
  expect(keptSection(entry)).toContain("Don't open this link");
  const [{ item: saved }] = await kept();
  expect(await describeItem(saved.id)).toBe(false);
  expect(web.opened).toEqual([]);
});

test("it can't be shared", async () => {
  const { id } = await itemForLink(BAD);
  await expect(share(ME, id, { kind: "pick" })).rejects.toThrow(DangerousSite);
  expect(await db.select().from(contribution)).toEqual([]);
});

test("a shared site that turns bad leaves public pages, and comes back once cleared", async () => {
  const saved = await createSave(ME, { url: "https://good.example/tool" });
  await share(ME, saved.id, { kind: "pick" });
  const isPublic = async () => {
    const found = await Promise.all([
      latestFeed(),
      searchItems("page"),
      getItem(saved.id).then((i) => (i ? [i] : [])),
    ]);
    return found.map((entries) => entries.length);
  };
  expect(await isPublic()).toEqual([1, 1, 1]);

  web.blocked.add("good.example");
  await daysPass();
  await checkSites(["good.example"]);
  expect(await isPublic()).toEqual([0, 0, 0]);
  expect(await listKept(ME)).toMatchObject([
    { row: { danger: "good.example" } },
  ]);

  web.blocked.delete("good.example");
  await daysPass();
  await checkSites(["good.example"]);
  expect(await isPublic()).toEqual([1, 1, 1]);
});

test("an assistant is told about the danger", async () => {
  const link = { url: BAD, about: "An offer" };
  expect(await saveLink(ME, link, null)).toEqual({
    saved: null,
    danger: "bad.example",
  });
});

test("the service gets only public site names, once a day each", async () => {
  await checkSites(["good.example", "good.example", null]);
  await checkSites(["good.example", "nas.local", "localhost", "192.168.1.4"]);
  expect(web.asked).toEqual(["good.example"]);
});

test("when the service is down, saving works and known dangers stay", async () => {
  await checkSites(["bad.example"]);
  await daysPass();
  web.serviceDown = true;
  vi.spyOn(console, "error").mockImplementation(() => {});

  expect(await checkSites(["bad.example"])).toEqual(
    new Map([["bad.example", "dangerous"]]),
  );
  await createSave(ME, { url: "https://good.example/" });
  expect(await kept()).toHaveLength(1);
});

test("with checks off, no one is asked and nothing is marked", async () => {
  await checkSites(["bad.example"]);
  web.asked = [];
  vi.stubEnv("SITE_FILTER_URL", "off");
  try {
    expect(await checkSites(["bad.example"])).toEqual(new Map());
    await createSave(ME, { url: BAD });
    expect(web.asked).toEqual([]);
  } finally {
    vi.stubEnv("SITE_FILTER_URL", undefined);
  }
});
