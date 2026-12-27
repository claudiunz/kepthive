import { Readable } from "node:stream";
import { eq } from "drizzle-orm";
import { beforeEach, expect, test, vi } from "vitest";
import { db } from "@/db";
import {
  category,
  draft,
  item,
  notification,
  project,
  save,
  user,
  verification,
} from "@/db/schema";

// What Eve can do to Ben, on the hub, with nothing but an account of her own.

const web = vi.hoisted(() => ({
  // Pages by address. Others can't be opened.
  pages: {} as Record<string, string>,
  after: [] as (() => Promise<void>)[],
  emails: 0,
  signedIn: { id: "eve" },
}));

vi.mock("next/server", () => ({
  after: (task: () => Promise<void>) => web.after.push(task),
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("./auth", () => ({ getUser: async () => web.signedIn }));
vi.mock("./email", () => ({
  canEmail: () => true,
  sendEmail: async () => {
    web.emails++;
  },
}));
vi.mock("node:https", () => ({
  get: (url: URL, _: object, done: (page: Readable) => void) => {
    const html = web.pages[url.href];
    done(
      Object.assign(Readable.from([Buffer.from(html ?? "")]), {
        statusCode: html === undefined ? 404 : 200,
        headers: { "content-type": "text/html" },
      }),
    );
    return { on: () => {} };
  },
}));
vi.stubEnv("BETTER_AUTH_URL", "https://kepthive.app");
vi.stubEnv("AI_PROVIDER", "none");
vi.stubEnv("SITE_FILTER_URL", "off");
vi.stubEnv("ADULT_FILTER_URL", "off");

const { saveItemAction } = await import("@/app/actions");
const { suggestCategory } = await import("./categories");
const { moveDrafts, saveNote } = await import("./drafts");
const { askEmailChange } = await import("./email-change");
const { sendConfirmLink } = await import("./email-confirmation");
const { toggleFollow } = await import("./follows");
const { withoutNotes, listKept } = await import("./library");
const { use } = await import("./limits");
const { addMentions, addOwnMentions } = await import("./mentions");
const { createSave, listSaves } = await import("./saves");
const { importEntries } = await import("./transfer");

const LONG_AGO = new Date("2026-01-01");

/** Runs what waits until the answer is sent. */
async function afterwards() {
  for (const task of web.after.splice(0)) await task();
}

async function addItem(url: string, title = url) {
  const [other] = await db
    .select()
    .from(category)
    .where(eq(category.slug, "other"));
  const [added] = await db
    .insert(item)
    .values({
      url,
      domain: new URL(url).hostname,
      type: "tool",
      title,
      summary: "",
      categoryId: other.id,
    })
    .returning();
  return added;
}

/** How many of many tries at once went through. */
async function atOnce(tries: number, run: () => Promise<unknown>) {
  const results = await Promise.allSettled(Array.from({ length: tries }, run));
  return results.filter((r) => r.status === "fulfilled").length;
}

beforeEach(async () => {
  await db.delete(user);
  await db.delete(item);
  await db.delete(verification);
  web.pages = {};
  web.after = [];
  web.emails = 0;
  await db.insert(user).values(
    ["eve", "ben"].map((id) => ({
      id,
      name: id,
      username: id,
      email: `${id}@example.com`,
      emailVerified: true,
      createdAt: LONG_AGO,
    })),
  );
});

test("Eve can't say where Ben's link leads", async () => {
  const link = "https://bank.example/accounts";
  await importEntries("eve", [
    {
      kind: "save",
      url: "https://evil.example/accounts",
      save: { status: "later", sourceUrl: link },
    },
  ]);
  await createSave("ben", { url: link });
  expect((await listSaves("ben")).map((s) => s.item.url)).toEqual([link]);

  // Nor when he sorts it from Drafts.
  const other = "https://bank.example/help";
  await importEntries("eve", [
    {
      kind: "save",
      url: "https://evil.example/help",
      save: { status: "later", sourceUrl: other },
    },
  ]);
  const [jar] = await db
    .insert(project)
    .values({ userId: "ben", name: "Bank", slug: "bank" })
    .returning();
  const [waiting] = await db
    .insert(draft)
    .values({ userId: "ben", link: other, url: other })
    .returning();
  await moveDrafts("ben", [waiting.id], jar.id, true);
  expect((await listSaves("ben", jar.id)).map((s) => s.item.url)).toEqual([
    other,
  ]);
});

test("Ben's own link still finds what he saved from it", async () => {
  const found = await addItem("https://tool.example/");
  await db.insert(save).values({
    userId: "ben",
    itemId: found.id,
    sourceUrl: "https://short.example/abc",
  });
  const again = await createSave("ben", { url: "https://short.example/abc" });
  expect(again.id).toBe(found.id);
});

test("a page can't describe another page of its site", async () => {
  web.pages["https://eve.host.example/"] =
    `<title>Eve's words</title><link rel="canonical" href="https://host.example/">`;
  web.pages["https://host.example/"] = "<title>The real host</title>";
  await createSave("eve", { url: "https://eve.host.example/" });
  const title = async () =>
    (
      await db.select().from(item).where(eq(item.url, "https://host.example/"))
    )[0].title;
  expect(await title()).toBe("host.example");
  await afterwards();
  expect(await title()).toBe("The real host");
});

test("a page still describes itself, without its query", async () => {
  web.pages["https://shop.example/tea?from=mail"] =
    `<title>Tea</title><link rel="canonical" href="https://shop.example/tea">`;
  const saved = await createSave("ben", {
    url: "https://shop.example/tea?from=mail",
  });
  expect(saved).toMatchObject({
    url: "https://shop.example/tea",
    title: "Tea",
  });
});

test("Eve can't put a save in Ben's jar, or see its name", async () => {
  const [jar] = await db
    .insert(project)
    .values({ userId: "ben", name: "Surprise party", slug: "party" })
    .returning();
  const { id } = await addItem("https://tool.example/");
  await expect(saveItemAction(id, jar.id)).rejects.toThrow("Jar not found.");
  expect(await listSaves("eve")).toEqual([]);
});

test("Eve can't fill Ben's notifications by following him again and again", async () => {
  for (let i = 0; i < 9; i++) await toggleFollow("eve", "user", "ben");
  expect(await db.$count(notification, eq(notification.userId, "ben"))).toBe(1);
});

test("asking many times at once sends no more emails", async () => {
  const eve = { id: "eve", email: "someone-else@example.com" };
  expect(await atOnce(20, () => sendConfirmLink(eve))).toBeLessThanOrEqual(3);
  expect(web.emails).toBeLessThanOrEqual(3);

  web.emails = 0;
  await atOnce(20, () => askEmailChange(eve, "ben-too@example.com"));
  await afterwards();
  // Each also warns the old address.
  expect(web.emails).toBeLessThanOrEqual(6);
});

test("doing many things at once doesn't get past a limit", async () => {
  vi.stubEnv("LIMIT_REPORTS_PER_DAY", "3");
  expect(await atOnce(20, () => use("eve", "report"))).toBe(3);
});

test("notes and suggested cells have a limit", async () => {
  vi.stubEnv("LIMIT_NOTES_PER_DAY", "1");
  vi.stubEnv("LIMIT_SUGGESTIONS_PER_DAY", "1");
  await saveNote("eve", { text: "One" }, null);
  await expect(saveNote("eve", { text: "Two" }, null)).rejects.toThrow(
    /a lot of notes/,
  );
  const cell = (name: string) => {
    const form = new FormData();
    form.set("name", name);
    form.set("description", "Things about this");
    return suggestCategory("eve", form);
  };
  await cell("Beekeeping");
  await expect(cell("Knitting")).rejects.toThrow(/a lot of cells/);
});

test("without notes, an assistant doesn't get what a note mentions", async () => {
  const [post, said, secret] = [
    await addItem("https://post.example/"),
    await addItem("https://said.example/"),
    await addItem("https://secret.example/"),
  ];
  const [kept] = await db
    .insert(save)
    .values({ userId: "ben", itemId: post.id, note: "Try secret.example" })
    .returning();
  await addMentions(post.id, [said.id]);
  // The page names one of them too.
  await addOwnMentions(kept.id, [secret.id, said.id]);

  const mentioned = (entries: Awaited<ReturnType<typeof listKept>>) =>
    entries.flatMap((e) =>
      "row" in e ? e.row.mentions.map((m) => m.domain).sort() : [],
    );
  const all = await listKept("ben");
  expect(mentioned(all)).toEqual(["said.example", "secret.example"]);
  expect(mentioned(withoutNotes(all))).toEqual(["said.example"]);
});

test("a draft from another copy is always a web address", async () => {
  await importEntries("ben", [
    {
      kind: "draft",
      id: crypto.randomUUID(),
      link: "javascript:8/alert(1)",
      createdAt: LONG_AGO.toISOString(),
    },
  ]);
  const [kept] = await db.select().from(draft);
  expect(new URL(kept.link ?? "").protocol).toBe("https:");
});
