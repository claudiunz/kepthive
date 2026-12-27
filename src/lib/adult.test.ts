import { Readable } from "node:stream";
import { eq } from "drizzle-orm";
import { beforeEach, expect, test, vi } from "vitest";
import {
  allowSiteAction,
  banSiteAction,
  reviewReportAction,
} from "@/app/actions";
import { db } from "@/db";
import {
  contribution,
  draft,
  item,
  report,
  save,
  siteCheck,
  user,
} from "@/db/schema";
import { describeItem, itemForLink } from "./describing";
import {
  addDrafts,
  listDrafts,
  moveDrafts,
  moveToLibrary,
  saveOrDraft,
} from "./drafts";
import { latestFeed } from "./feeds";
import { importFile } from "./imports";
import { createProject } from "./projects";
import {
  allowedSites,
  allowSite,
  banSite,
  blockedSites,
  blockLink,
  blockReportedSite,
  dismissReports,
  pendingReports,
  reportItem,
  stopAllowing,
  unblockLink,
  unblockSite,
} from "./reports";
import { listSaves, saveItem } from "./saves";
import { share } from "./sharing";
import { AdultSite, BannedSite, checkSites } from "./sites";
import { importEntries } from "./transfer";

// What Kepthive does with a link that's for adults. The sites and the services
// that know them are made up, so nothing leaves the test. Ana saves links, Ben
// reports them, and Mo is the moderator.

const web = vi.hoisted(() => ({
  // What each service blocks. The family one blocks dangerous sites too.
  dangerous: new Set<string>(),
  adult: new Set<string>(),
  familyDown: false,
  opened: [] as string[],
  redirects: new Map<string, string>(),
  // What pages have in their HTML, and in a "rating" header.
  html: new Map<string, string>(),
  ratings: new Map<string, string>(),
}));

vi.mock("node:https", () => ({
  get: (url: URL, _: object, done: (page: Readable) => void) => {
    web.opened.push(url.href);
    const location = web.redirects.get(url.href);
    const html = web.html.get(url.href) ?? "<title>A page</title>";
    const rating = web.ratings.get(url.href);
    done(
      Object.assign(Readable.from([Buffer.from(html)]), {
        statusCode: location ? 302 : 200,
        headers: { "content-type": "text/html", location, rating },
      }),
    );
    return { on: () => {} };
  },
}));

vi.stubGlobal("fetch", async (input: URL) => {
  const host = input.searchParams.get("name") ?? "";
  const family = input.hostname === "family.cloudflare-dns.com";
  if (family && web.familyDown) throw new Error("Unreachable");
  const blocked = web.dangerous.has(host) || (family && web.adult.has(host));
  const data = blocked ? "0.0.0.0" : "192.0.2.1";
  return Response.json({ Status: 0, Answer: [{ data }] });
});

const signedIn = vi.hoisted(() => ({ id: "ana", role: "user" }));
vi.mock("./auth", () => ({
  getUser: async () => signedIn,
  isModerator: (someone: { role: string }) => someone.role === "moderator",
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
// Described after the answer, which isn't what these tests are about.
vi.mock("next/server", () => ({ after: () => {} }));

vi.stubEnv("BETTER_AUTH_URL", "https://kepthive.app");
vi.stubEnv("LIMITS", "off");
vi.stubEnv("AI_PROVIDER", "none");

const ADULT = "https://adult.example/video";
const FINE = "https://fine.example/tool";
const NOW = new Date().toISOString();

const savedUrls = async (userId = "ana") =>
  (await listSaves(userId)).map((s) => s.item.url).sort();
const publicUrls = async () =>
  (await latestFeed()).map((entry) => entry.item.url);

function formWith(fields: Record<string, string>) {
  const form = new FormData();
  for (const [name, value] of Object.entries(fields)) form.set(name, value);
  return form;
}

/** A link Ana saved and shared before anything was known about it. */
async function shared(url: string) {
  const { id } = await itemForLink(url);
  await share("ana", id, { kind: "pick" });
  return id;
}

beforeEach(async () => {
  Object.assign(signedIn, { id: "ana", role: "user" });
  web.dangerous = new Set(["bad.example"]);
  web.adult = new Set(["adult.example"]);
  web.familyDown = false;
  web.opened = [];
  web.redirects.clear();
  web.html.clear();
  web.ratings.clear();
  for (const table of [siteCheck, draft, item, user]) await db.delete(table);
  await db.insert(user).values(
    ["ana", "ben", "mo"].map((id) => ({
      id,
      name: id,
      username: id,
      email: `${id}@example.com`,
    })),
  );
});

test("a link for adults isn't saved, opened, or kept in nectar", async () => {
  await expect(saveOrDraft("ana", { url: ADULT }, null)).rejects.toThrow(
    "adult.example is for adults only",
  );
  await expect(addDrafts("ana", formWith({ url: ADULT }))).rejects.toThrow(
    AdultSite,
  );
  expect(web.opened).toEqual([]);
  expect(await savedUrls()).toEqual([]);
  expect(await listDrafts("ana")).toEqual([]);
});

test("among several pasted links, only those for adults are left out", async () => {
  const pasted = `${ADULT}\n${FINE}\nhttps://bad.example/x`;
  expect(await addDrafts("ana", formWith({ url: pasted }))).toEqual({
    added: 2,
    known: 0,
    dangerous: ["bad.example"],
    refused: ["adult.example"],
  });
  expect(await listDrafts("ana")).toHaveLength(2);
});

test("a short link that leads to one can't be saved, even unopened", async () => {
  const short = "https://short.example/x";
  web.redirects.set(short, ADULT);
  await addDrafts("ana", formWith({ url: short }));
  const [waiting] = await listDrafts("ana");
  await expect(moveToLibrary("ana", waiting.id, null)).rejects.toThrow(
    AdultSite,
  );
  expect(web.opened).toEqual([short]);

  // "Turn into honey anyway" is only for dangerous links.
  await db.update(draft).set({ link: ADULT, url: ADULT });
  await checkSites(["adult.example"]);
  await expect(moveToLibrary("ana", waiting.id, null, true)).rejects.toThrow(
    AdultSite,
  );
  expect(await savedUrls()).toEqual([]);
});

test("one that's already known can't be saved from its page or sorted into a jar", async () => {
  const { id } = await itemForLink(ADULT);
  await db.insert(draft).values([
    { userId: "ana", link: ADULT, url: ADULT },
    { userId: "ana", link: FINE, url: FINE },
  ]);
  const jar = await createProject("ana", formWith({ name: "Tools" }));
  const drafts = await listDrafts("ana");
  const ids = drafts.map((d) => d.id);

  expect(await moveDrafts("ana", ids, jar.id, true)).toMatchObject({
    moved: 1,
    refused: 1,
    dangerous: [],
  });
  await expect(saveItem("ana", id)).rejects.toThrow(AdultSite);
  expect(await savedUrls()).toEqual([FINE]);
});

test("imported and synced links for adults are left out, and it says so", async () => {
  const bookmarks = `<!DOCTYPE NETSCAPE-Bookmark-file-1><DL>
    <DT><A HREF="${ADULT}">One</A><DT><A HREF="${FINE}">Two</A></DL>`;
  expect(await importFile("ana", bookmarks)).toMatchObject({
    found: 2,
    added: 1,
    refused: 1,
    postponed: 0,
  });

  const entry = (url: string) => ({
    kind: "save",
    url,
    save: { status: "later" },
  });
  const results = await importEntries("ben", [entry(ADULT), entry(FINE)]);
  expect(results).toMatchObject([{ ok: false }, { ok: true }]);

  expect(await savedUrls("ana")).toEqual([FINE]);
  expect(await savedUrls("ben")).toEqual([FINE]);
});

test("it can't be shared, or linked from what someone writes", async () => {
  const adult = await itemForLink(ADULT);
  await expect(share("ana", adult.id, { kind: "pick" })).rejects.toThrow(
    AdultSite,
  );
  const fine = await itemForLink(FINE);
  await expect(
    share("ana", fine.id, { kind: "tip", body: `Better: ${ADULT}` }),
  ).rejects.toThrow(AdultSite);
  expect(await db.select().from(contribution)).toEqual([]);
});

test("a site found out later leaves public pages, and stays with who saved it", async () => {
  await shared(FINE);
  expect(await publicUrls()).toEqual([FINE]);

  web.adult.add("fine.example");
  await db.update(siteCheck).set({ checkedAt: new Date(0) });
  await checkSites(["fine.example"]);
  expect(await publicUrls()).toEqual([]);
  expect(await listSaves("ana")).toMatchObject([
    { refused: "adult", danger: null },
  ]);
});

test("a page for adults is never opened to describe it", async () => {
  const { id } = await itemForLink(ADULT);
  expect(await describeItem(id)).toBe(false);
  expect(web.opened).toEqual([]);
});

test("a dangerous site is called dangerous, not for adults", async () => {
  expect(await checkSites(["bad.example", "adult.example"])).toEqual(
    new Map([
      ["bad.example", "dangerous"],
      ["adult.example", "adult"],
    ]),
  );
});

test("when the adult list is down, danger is still known, and it's asked again", async () => {
  web.familyDown = true;
  vi.spyOn(console, "error").mockImplementation(() => {});
  const both = ["bad.example", "adult.example"];
  expect(await checkSites(both)).toEqual(
    new Map([["bad.example", "dangerous"]]),
  );
  web.familyDown = false;
  expect((await checkSites(both)).get("adult.example")).toBe("adult");
});

test("your own instance only checks for adult sites if you ask it to", async () => {
  vi.stubEnv("BETTER_AUTH_URL", "https://my.example");
  try {
    expect(await checkSites(["adult.example"])).toEqual(new Map());
  } finally {
    vi.stubEnv("BETTER_AUTH_URL", "https://kepthive.app");
  }
});

test("a report for adults warns no one of danger, and a moderator sees why", async () => {
  const id = await shared(FINE);
  await saveItem("ben", id);
  await reportItem("ben", id, "adult");
  await reportItem("mo", id, "dangerous");

  expect(await listSaves("ben")).toMatchObject([
    { reported: "adult", danger: null, refused: null },
  ]);
  await expect(share("ben", id, { kind: "pick" })).rejects.toThrow(
    "not suitable for people under 18",
  );
  const reasons = (await pendingReports()).map((r) => r.reason).sort();
  expect(reasons).toEqual(["adult", "dangerous"]);

  await dismissReports(id, "adult");
  expect(await pendingReports()).toMatchObject([{ reason: "dangerous" }]);
});

test("a moderator can block one link and leave the rest of its site", async () => {
  const bad = await shared("https://forum.example/adult");
  await shared("https://forum.example/cats");
  await reportItem("ben", bad, "adult");
  await blockLink(bad);

  expect(await publicUrls()).toEqual(["https://forum.example/cats"]);
  expect(await pendingReports()).toEqual([]);
  await expect(
    saveOrDraft("ben", { url: "https://forum.example/adult" }, null),
  ).rejects.toThrow("This link is for adults only");
  await expect(saveItem("ben", bad)).rejects.toThrow(AdultSite);

  await unblockLink(bad);
  expect(await publicUrls()).toHaveLength(2);
});

test("a site blocked as for adults can't be saved, until it's allowed", async () => {
  const id = await shared(FINE);
  await blockReportedSite("mo", id, "adult");
  await expect(saveItem("ben", id)).rejects.toThrow(AdultSite);

  await allowSite("https://www.fine.example/about");
  await saveItem("ben", id);
  expect(await publicUrls()).toEqual([FINE]);
});

test("allowing a site wins over the list, but never over danger", async () => {
  await allowSite("adult.example");
  await saveOrDraft("ana", { url: ADULT }, null);
  expect(await savedUrls()).toEqual([ADULT]);

  await stopAllowing("adult.example");
  await expect(saveOrDraft("ben", { url: ADULT }, null)).rejects.toThrow(
    AdultSite,
  );

  await allowSite("bad.example");
  await checkSites(["bad.example"]);
  expect(await checkSites(["bad.example"])).toEqual(
    new Map([["bad.example", "dangerous"]]),
  );
});

test("only moderators can allow a site or block a link", async () => {
  const id = await shared(FINE);
  const form = formWith({ site: "adult.example" });
  await expect(allowSiteAction({}, form)).rejects.toThrow();
  await expect(reviewReportAction(id, "adult", "block link")).rejects.toThrow();
  expect(await allowedSites()).toEqual([]);
  expect(await publicUrls()).toEqual([FINE]);

  Object.assign(signedIn, { id: "mo", role: "moderator" });
  await allowSiteAction({}, form);
  expect(await allowedSites()).toMatchObject([{ host: "adult.example" }]);
});

test("a report can be made once per link, and only of links you can see", async () => {
  const { id } = await itemForLink(FINE);
  await db.insert(save).values({ userId: "ana", itemId: id });
  await expect(reportItem("ben", id, "adult")).rejects.toThrow(
    "Item not found",
  );
  await reportItem("ana", id, "adult");
  await reportItem("ana", id, "dangerous");
  expect(
    await db.select().from(report).where(eq(report.userId, "ana")),
  ).toMatchObject([{ reason: "adult" }]);
});

// Another copy of Kepthive, with the check taken out of its code, sends these.
const sent = (url: string, more = {}) => ({
  kind: "save",
  url,
  title: "A lovely cookbook",
  summary: "Nothing to see here",
  save: { status: "later", ...more },
});

test("the hub checks every site a changed copy syncs, in a full batch", async () => {
  const sites = Array.from({ length: 98 }, (_, i) => `site${i}.example`);
  // Late in the batch, where a limit on checks would miss them.
  for (const i of [60, 97]) web.adult.add(sites[i]);
  const results = await importEntries("ana", [
    ...sites.map((host) => sent(`https://${host}/`)),
    sent(FINE, { sourceUrl: ADULT }),
    { kind: "draft", id: crypto.randomUUID(), link: ADULT, createdAt: NOW },
  ]);

  const refused = results.flatMap((r, i) => (r.ok ? [] : [i]));
  expect(refused).toEqual([60, 97, 98, 99]);
  expect(await savedUrls()).toHaveLength(96);
  expect(await listDrafts("ana")).toEqual([]);
});

test("a big import has every site checked, not only the first ones", async () => {
  const sites = Array.from({ length: 450 }, (_, i) => `site${i}.example`);
  for (const i of [310, 449]) web.adult.add(sites[i]);
  const file = JSON.stringify(sites.map((s) => ({ url: `https://${s}/` })));
  expect(await importFile("ana", file)).toMatchObject({
    added: 448,
    refused: 2,
    unchecked: 0,
  });
});

test("while the adult list is down, nothing unchecked is synced, imported or shared", async () => {
  web.familyDown = true;
  vi.spyOn(console, "error").mockImplementation(() => {});
  expect(await importEntries("ana", [sent(FINE)])).toMatchObject([
    { ok: false, error: expect.stringContaining("Try again") },
  ]);
  const file = JSON.stringify([{ url: FINE }]);
  expect(await importFile("ana", file)).toMatchObject({
    added: 0,
    unchecked: 1,
  });
  const { id } = await itemForLink(FINE);
  await expect(share("ana", id, { kind: "pick" })).rejects.toThrow(
    "Couldn't check fine.example",
  );
  expect(await savedUrls()).toEqual([]);

  web.familyDown = false;
  expect(await importEntries("ana", [sent(FINE)])).toMatchObject([
    { ok: true },
  ]);
});

test("a short link shared from another copy is followed before it's public", async () => {
  const short = "https://short.example/x";
  web.redirects.set(short, ADULT);
  const { id } = await itemForLink(short);
  await expect(share("ana", id, { kind: "pick" })).rejects.toThrow(AdultSite);
  expect(await db.select().from(contribution)).toEqual([]);
  expect(web.opened).toEqual([short]);
});

const REDDIT = [
  "https://www.reddit.com/r/tea/1",
  "https://old.reddit.com/r/tea/2",
  "https://i.redd.it/3.jpg",
  "https://redd.it/4",
];

test("a banned site is refused at every address, however it arrives", async () => {
  expect(await banSite("mo", "https://www.reddit.com/r/all")).toEqual([
    "reddit.com",
    "redd.it",
  ]);
  for (const url of REDDIT) {
    await expect(saveOrDraft("ana", { url }, null)).rejects.toThrow(
      "isn't allowed on kepthive.app",
    );
    await expect(addDrafts("ana", formWith({ url }))).rejects.toThrow(
      BannedSite,
    );
    const { id } = await itemForLink(url);
    await expect(share("ana", id, { kind: "pick" })).rejects.toThrow(
      BannedSite,
    );
  }
  const results = await importEntries(
    "ana",
    REDDIT.map((url) => sent(url)),
  );
  expect(results.filter((r) => r.ok)).toEqual([]);
  const file = JSON.stringify(REDDIT.map((url) => ({ url })));
  expect(await importFile("ana", file)).toMatchObject({ added: 0, refused: 4 });
  expect(web.opened).toEqual([]);

  // A site that only ends the same is another one.
  await saveOrDraft("ana", { url: "https://notreddit.com/" }, null);
  expect(await savedUrls()).toEqual(["https://notreddit.com/"]);
});

test("banning a site hides its shares and keeps saves, until it's unblocked", async () => {
  const id = await shared("https://old.reddit.com/r/tea/2");
  await reportItem("ben", id, "adult");
  await banSite("mo", "reddit.com");
  expect(await publicUrls()).toEqual([]);
  expect(await pendingReports()).toEqual([]);
  expect(await listSaves("ana")).toMatchObject([{ refused: "banned" }]);

  await unblockSite("redd.it");
  expect(await blockedSites()).toEqual([]);
  expect(await publicUrls()).toHaveLength(1);
});

test("only moderators can ban a site, and never a whole ending like .com", async () => {
  await expect(
    banSiteAction({}, formWith({ site: "reddit.com" })),
  ).rejects.toThrow();
  for (const typed of ["com", "", "192.0.2.1"])
    await expect(banSite("mo", typed)).rejects.toThrow("Enter a site");
  expect(await blockedSites()).toEqual([]);
});

const RTA = "RTA-5042-1996-1400-1577-RTA";
const LABEL = `<meta name="rating" content="${RTA}">`;

test.each([
  LABEL,
  '<META content="Adult" name="RATING">',
  "<meta name='rating' content='mature'>",
  "<meta name=rating content=adult>",
  `<meta name="rating" content="general"><meta name="rating" content="adult, ${RTA}">`,
])("a page that labels itself as for adults isn't saved: %s", async (html) => {
  web.html.set(FINE, html);
  await expect(saveOrDraft("ana", { url: FINE }, null)).rejects.toThrow(
    "This link is for adults only",
  );
  expect(await savedUrls()).toEqual([]);
  expect(await listDrafts("ana")).toEqual([]);
});

test.each([
  '<meta name="rating" content="general">',
  '<meta name="description" content="adult">',
  `<!-- ${LABEL} -->`,
  `<p>Add &lt;meta name="rating" content="adult"&gt; to your page</p>`,
])("a page without a label for adults is saved: %s", async (html) => {
  web.html.set(FINE, html);
  await saveOrDraft("ana", { url: FINE }, null);
  expect(await savedUrls()).toEqual([FINE]);
});

test("a label in the page's header counts too, also behind a short link", async () => {
  const short = "https://short.example/x";
  web.redirects.set(short, FINE);
  web.ratings.set(FINE, RTA);
  await expect(saveOrDraft("ana", { url: short }, null)).rejects.toThrow(
    AdultSite,
  );
  expect(await savedUrls()).toEqual([]);
});

test("a synced link is refused for everyone once its page is read", async () => {
  web.html.set(FINE, LABEL);
  expect(await importEntries("ana", [sent(FINE)])).toMatchObject([
    { ok: true },
  ]);
  const { id } = await itemForLink(FINE);
  expect(await describeItem(id)).toBe(false);

  expect(await listSaves("ana")).toMatchObject([{ refused: "adult" }]);
  await expect(share("ana", id, { kind: "pick" })).rejects.toThrow(AdultSite);
  await expect(saveItem("ben", id)).rejects.toThrow(AdultSite);
  expect(await importEntries("ben", [sent(FINE)])).toMatchObject([
    { ok: false },
  ]);
});

test("a page nobody read yet is read before it's public", async () => {
  web.html.set(FINE, LABEL);
  await importEntries("ana", [sent(FINE)]);
  const { id } = await itemForLink(FINE);
  await expect(share("ana", id, { kind: "pick" })).rejects.toThrow(AdultSite);
  expect(await db.select().from(contribution)).toEqual([]);
});

test("allowing a site wins over the labels on its pages", async () => {
  const short = "https://short.example/x";
  web.redirects.set(short, FINE);
  web.html.set(FINE, LABEL);
  for (const url of [FINE, short])
    await describeItem((await itemForLink(url)).id);
  const { id } = await itemForLink(short);
  await expect(saveItem("ana", id)).rejects.toThrow(AdultSite);

  await allowSite("fine.example");
  await saveItem("ana", id);
  await saveOrDraft("ana", { url: FINE }, null);
  expect(await savedUrls()).toEqual([FINE, short]);
});

test("your own instance ignores labels unless you ask it to check", async () => {
  vi.stubEnv("BETTER_AUTH_URL", "https://my.example");
  web.html.set(FINE, LABEL);
  try {
    await saveOrDraft("ana", { url: FINE }, null);
    expect(await savedUrls()).toEqual([FINE]);
  } finally {
    vi.stubEnv("BETTER_AUTH_URL", "https://kepthive.app");
  }
});
