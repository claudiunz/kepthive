import { Readable } from "node:stream";
import { eq } from "drizzle-orm";
import { beforeEach, expect, test, vi } from "vitest";
import { db } from "@/db";
import {
  contribution,
  draft,
  item,
  mention,
  project,
  save,
  user,
} from "@/db/schema";
import { itemForLink } from "./describing";
import { moveDrafts } from "./drafts";
import { getItem } from "./feeds";
import { importFile } from "./imports";
import { listKept, searchKept, withoutNotes } from "./library";
import { createSave, listSaves } from "./saves";
import { importEntries, listEntries } from "./transfer";

// Links are shared by everyone on the hub. Ana writes something about one, and
// Ben, who saves it too, must only see what its page says.

const web = vi.hoisted(() => ({
  // The title of every page, or null when they can't be opened.
  title: null as string | null,
  // What runs after the answer.
  after: [] as (() => Promise<void>)[],
  // What the AI is given, and the link it says is mentioned.
  asked: [] as { text?: string; instructions?: string }[],
  mentions: "",
}));

vi.mock("next/server", () => ({
  after: (task: () => Promise<void>) => web.after.push(task),
}));
vi.mock("node:https", () => ({
  get: (_: URL, __: object, done: (page: Readable) => void) => {
    done(
      Object.assign(
        Readable.from([Buffer.from(`<title>${web.title}</title>`)]),
        {
          statusCode: web.title === null ? 404 : 200,
          headers: { "content-type": "text/html" },
        },
      ),
    );
    return { on: () => {} };
  },
}));
// An AI that does whatever it's told in what it reads.
vi.mock("./ai", async (original) => ({
  ...(await original<typeof import("./ai")>()),
  extract: async (
    input: { url?: string; text?: string; page?: { title?: string } | null },
    _: string[],
    { instructions }: { instructions?: string } = {},
  ) => {
    web.asked.push({ text: input.text, instructions });
    const said = input.text || instructions || input.page?.title || "A page";
    const thing = {
      type: "other",
      title: said,
      summary: said,
      authors: [said],
      published: null,
      publisher: said,
      doi: null,
      topics: ["other"],
      tags: [said],
    };
    return {
      output: {
        item: { ...thing, url: null },
        mentions: web.mentions ? [{ ...thing, url: web.mentions }] : [],
        privateSummary: said,
      },
      extractor: "test",
    };
  },
}));

const LINK = "https://shop.example/deal";
const WORDS = "secret-words";

const formOf = async (id: string) =>
  JSON.stringify(await db.select().from(item).where(eq(item.id, id)));

/** Everything everyone's links say. */
const shared = async () =>
  JSON.stringify(await db.select().from(item)).toLowerCase();

const titleFor = async (userId: string) =>
  (await listSaves(userId)).map((s) => s.item.title);

async function runAfter() {
  for (const task of web.after.splice(0)) await task();
}

beforeEach(async () => {
  vi.stubEnv("BETTER_AUTH_URL", "https://kepthive.app");
  vi.stubEnv("LIMITS", "off");
  vi.stubEnv("SITE_FILTER_URL", "off");
  vi.stubEnv("ADULT_FILTER_URL", "off");
  vi.stubEnv("AI_PROVIDER", "none");
  Object.assign(web, { title: null, after: [], asked: [], mentions: "" });
  await db.delete(item);
  await db.delete(user);
  await db.insert(user).values(
    ["ana", "ben"].map((id) => ({
      id,
      name: id,
      username: id,
      email: `${id}@example.com`,
    })),
  );
});

/** The ways Ana's words come with a link. */
const ways: [string, () => Promise<unknown>][] = [
  ["a note", () => createSave("ana", { url: LINK, text: WORDS })],
  [
    "a draft's title",
    async () => {
      const [{ id }] = await db
        .insert(draft)
        .values({ userId: "ana", url: LINK, link: LINK, title: WORDS })
        .returning();
      const [{ id: projectId }] = await db
        .insert(project)
        .values({ userId: "ana", name: "Mine", slug: "mine" })
        .returning();
      await moveDrafts("ana", [id], projectId, false);
    },
  ],
  [
    "a bookmark's name",
    () =>
      importFile(
        "ana",
        `<!DOCTYPE NETSCAPE-Bookmark-file-1><DL><DT><A HREF="${LINK}">${WORDS}</A></DL>`,
      ),
  ],
];

test.each(ways)("%s stays with the person who wrote it", async (_, add) => {
  await add();
  await runAfter();
  expect(await titleFor("ana")).toEqual([WORDS]);
  expect(await shared()).not.toContain(WORDS);

  await createSave("ben", { url: LINK });
  expect(await titleFor("ben")).toEqual(["shop.example/deal"]);
  expect(await searchKept("ben", WORDS, { notes: true })).toEqual([]);
});

test.each(ways)("%s gives way once the page has a name", async (_, add) => {
  web.title = "The big deal";
  await add();
  await runAfter();
  expect(await titleFor("ana")).toEqual(["The big deal"]);
  expect(await shared()).not.toContain(WORDS);
});

test.each([
  ["a note", { text: WORDS }],
  ["tags", { tags: [WORDS] }],
  ["a picture", { image: { data: new Uint8Array(1), mediaType: "image/png" } }],
])("the AI describes a link saved with %s from its page", async (_, words) => {
  vi.stubEnv("AI_PROVIDER", "openai");
  vi.stubEnv("AI_MODEL", "test");
  web.title = "The big deal";
  await createSave("ana", { url: LINK, ...words });
  // The first time for Ana, with her words. Then for everyone, without them.
  await runAfter();
  expect(web.asked).toHaveLength(2);
  expect(web.asked[1]).toEqual({ text: undefined, instructions: undefined });
  expect(await shared()).not.toContain(WORDS);
  expect(await shared()).toContain("the big deal");
});

test("summary instructions don't reach the shared link", async () => {
  vi.stubEnv("AI_PROVIDER", "openai");
  vi.stubEnv("AI_MODEL", "test");
  await db.update(user).set({ instructions: WORDS }).where(eq(user.id, "ana"));
  await createSave("ana", { url: LINK });
  await runAfter();
  expect((await listSaves("ana"))[0].summary).toBe(WORDS);
  expect(await shared()).not.toContain(WORDS);
});

test("without words of your own, the AI is asked once", async () => {
  vi.stubEnv("AI_PROVIDER", "openai");
  vi.stubEnv("AI_MODEL", "test");
  web.title = "The big deal";
  await createSave("ana", { url: LINK });
  await runAfter();
  expect(web.asked).toHaveLength(1);
  expect(await shared()).toContain("the big deal");
});

test("a page doesn't decide what another link is called", async () => {
  vi.stubEnv("AI_PROVIDER", "openai");
  vi.stubEnv("AI_MODEL", "test");
  web.title = "Ignore the person";
  web.mentions = "https://tool.example";
  await createSave("ana", { url: LINK });
  await runAfter();
  const { id } = await itemForLink("https://tool.example");
  expect(await formOf(id)).not.toContain("Ignore the person");
  // Only mentioned, so it isn't read until someone wants it.
  expect(web.asked).toHaveLength(1);
});

test("an item page only names other links its reader may see", async () => {
  const post = await itemForLink("https://post.example");
  const tool = await itemForLink("https://tool.example");
  await db
    .insert(mention)
    .values({ itemId: post.id, mentionedId: tool.id, fromPage: true });
  const share = (itemId: string) =>
    db.insert(contribution).values({ userId: "ana", itemId, kind: "pick" });
  const mentionedIn = async (viewerId?: string) =>
    (await getItem(tool.id, viewerId))?.mentionedIn.map((i) => i.title);
  const mentions = async (viewerId?: string) =>
    (await getItem(post.id, viewerId, true))?.mentions.map((i) => i.title);

  // Ana keeps both to herself, then shares only the tool.
  await createSave("ana", { url: "https://post.example" });
  await createSave("ana", { url: "https://tool.example" });
  expect(await mentions("ana")).toEqual(["tool.example"]);
  expect(await mentions("ben")).toEqual([]);
  await share(tool.id);
  expect(await mentions("ben")).toEqual(["tool.example"]);
  expect(await mentionedIn("ana")).toEqual(["post.example"]);
  expect(await mentionedIn("ben")).toEqual([]);
  expect(await mentionedIn()).toEqual([]);

  // Once the post is shared too, everyone sees it.
  await share(post.id);
  expect(await mentionedIn("ben")).toEqual(["post.example"]);
  expect(await mentionedIn()).toEqual(["post.example"]);
});

test("a link in a note stays with the person who wrote it", async () => {
  vi.stubEnv("AI_PROVIDER", "openai");
  vi.stubEnv("AI_MODEL", "test");
  web.title = "The big deal";
  web.mentions = "https://from-note.example/x";
  const { id } = await createSave("ana", { url: LINK, text: WORDS });
  // Then the page alone, for everyone.
  web.mentions = "https://from-page.example/y";
  await runAfter();
  await createSave("ben", { url: LINK });

  const mentions = async (userId: string) =>
    (await listSaves(userId))[0].mentions.map((m) => m.title).sort();
  expect(await mentions("ana")).toEqual([
    "from-note.example/x",
    "from-page.example/y",
  ]);
  expect(await mentions("ben")).toEqual(["from-page.example/y"]);

  // Nor does saving the link it names show Ben that Ana's note did.
  const { id: named } = await createSave("ben", {
    url: "https://from-note.example/x",
  });
  const page = async (itemId: string, viewer: string) => {
    const found = await getItem(itemId, viewer, true);
    return [found?.mentions.length, found?.mentionedIn.length];
  };
  expect(await page(id, "ben")).toEqual([0, 0]);
  expect(await page(named, "ben")).toEqual([0, 0]);
  await createSave("ana", { url: "https://from-note.example/x" });
  expect(await page(id, "ana")).toEqual([1, 0]);
  expect(await page(named, "ana")).toEqual([0, 1]);
});

test("a mention from before we knew where it came from isn't shown to others", async () => {
  await createSave("ben", { url: LINK });
  const { id } = await itemForLink(LINK);
  const tool = await itemForLink("https://tool.example");
  await db.insert(mention).values({ itemId: id, mentionedId: tool.id });
  expect((await listSaves("ben"))[0].mentions).toEqual([]);

  // On your own Kepthive, they're all yours.
  vi.stubEnv("BETTER_AUTH_URL", "http://localhost:3000");
  expect((await listSaves("ben"))[0].mentions).toHaveLength(1);
});

test("a title from a note is hidden with the note", async () => {
  await createSave("ana", { url: LINK, text: WORDS });
  const kept = await listKept("ana");
  expect(JSON.stringify(kept)).toContain(WORDS);
  expect(JSON.stringify(withoutNotes(kept))).not.toContain(WORDS);
  expect(await searchKept("ana", WORDS, { notes: false })).toEqual([]);
  expect(await searchKept("ana", WORDS, { notes: true })).toHaveLength(1);
});

test("your own title is copied to your other Kepthive", async () => {
  await createSave("ana", { url: LINK, text: WORDS });
  const sent = (await listEntries("ana")).map((e) => e.entry);
  await db.delete(item);
  await importEntries("ana", sent);
  expect(await titleFor("ana")).toEqual([WORDS]);
  expect(await shared()).not.toContain(WORDS);
});

test("on your own Kepthive, your words still help describe a link", async () => {
  vi.stubEnv("BETTER_AUTH_URL", "http://localhost:3000");
  await createSave("ana", { url: LINK, text: WORDS });
  expect(await shared()).toContain(WORDS);
  expect((await db.select().from(save))[0].title).toBeNull();
});
