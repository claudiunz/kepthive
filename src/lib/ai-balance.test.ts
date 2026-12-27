import { Readable } from "node:stream";
import { eq, sql } from "drizzle-orm";
import { beforeEach, expect, test, vi } from "vitest";
import { db } from "@/db";
import { aiMonth, aiUsage, item, user } from "@/db/schema";
import {
  aiCosts,
  aiStanding,
  findAccount,
  giveMonth,
  inUnits,
  leftForEveryone,
  monthLater,
  setAiOff,
  startCall,
} from "./ai-balance";
import { importFile } from "./imports";
import { createSave, listSaves, summariseSave } from "./saves";

// Who the AI runs for, and what it costs them. Ana and Pat each paid for a
// month, with $4 of AI, Fay has a free account, and Mo is the admin.

const web = vi.hoisted(() => ({
  // What runs after the answer.
  after: [] as (() => Promise<void>)[],
  // What the AI answers next. When it runs out, a good description.
  answers: [] as (string | number)[],
  asked: 0,
}));

vi.mock("next/server", () => ({
  after: (task: () => Promise<void>) => web.after.push(task),
}));
vi.mock("node:https", () => ({
  get: (_: URL, __: object, done: (page: Readable) => void) => {
    done(
      Object.assign(Readable.from([Buffer.from("<title>Its page</title>")]), {
        statusCode: 200,
        headers: { "content-type": "text/html" },
      }),
    );
    return { on: () => {} };
  },
}));

const DESCRIPTION = JSON.stringify({
  item: {
    url: null,
    type: "article",
    title: "Described by AI",
    summary: "What it is",
    authors: [],
    published: null,
    publisher: null,
    doi: null,
    topics: ["other"],
    tags: [],
  },
  mentions: [],
  privateSummary: "For you",
});

// The AI service. Every answer takes 1,000 tokens in and 200 out: $0.0009.
vi.stubGlobal("fetch", async () => {
  web.asked++;
  const answer = web.answers.shift() ?? DESCRIPTION;
  if (typeof answer === "number") return new Response("{}", { status: answer });
  return Response.json({
    id: "1",
    object: "chat.completion",
    created: 0,
    model: "test",
    choices: [
      {
        index: 0,
        message: { role: "assistant", content: answer },
        finish_reason: "stop",
      },
    ],
    usage: { prompt_tokens: 1000, completion_tokens: 200, total_tokens: 1200 },
  });
});

const link = (n: number) => `https://site.example/page-${n}`;

const titles = async (userId: string) =>
  (await listSaves(userId)).map((s) => s.item.title);

const PLAN = 4_000_000;

const left = async (userId: string) => (await aiStanding(userId)).left;

/** What an account's AI took off its paid month, in micros. */
const spent = async (userId: string) => PLAN - ((await left(userId)) ?? 0);

/** Starts and ends someone's month earlier. */
const shift = (userId: string, days: number) =>
  db
    .update(aiMonth)
    .set({
      startsAt: sql`${aiMonth.startsAt} - make_interval(days => ${days})`,
      endsAt: sql`${aiMonth.endsAt} - make_interval(days => ${days})`,
    })
    .where(eq(aiMonth.userId, userId));

async function runAfter() {
  for (const task of web.after.splice(0)) await task();
}

/** As if the AI was used before: by default just now, for free. */
const used = (values: Partial<typeof aiUsage.$inferInsert>) =>
  db.insert(aiUsage).values({
    task: "extract",
    model: "test",
    inputTokens: 0,
    outputTokens: 0,
    ...values,
  });

beforeEach(async () => {
  for (const [name, value] of Object.entries({
    BETTER_AUTH_URL: "https://kepthive.app",
    BETTER_AUTH_SECRET: "a secret only for these tests, long enough",
    LIMITS: "off",
    SITE_FILTER_URL: "off",
    ADULT_FILTER_URL: "off",
    AI_PROVIDER: "openai-compatible",
    AI_BASE_URL: "https://ai.example/v1",
    AI_MODEL: "test",
    AI_STRUCTURED_OUTPUTS: "true",
    AI_PLAN_BUDGET: "4",
    AI_PRICE_INPUT: "0.5",
    AI_PRICE_OUTPUT: "2",
  }))
    vi.stubEnv(name, value);
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  Object.assign(web, { after: [], answers: [], asked: 0 });
  for (const table of [aiMonth, aiUsage, item, user]) await db.delete(table);
  await db.insert(user).values([
    { id: "ana", name: "ana", email: "ana@example.com" },
    { id: "pat", name: "pat", email: "pat@example.com" },
    { id: "fay", name: "fay", username: "fay", email: "fay@example.com" },
    { id: "mo", name: "mo", email: "mo@example.com", role: "admin" },
  ]);
  await giveMonth("ana", "invoice-ana");
  await giveMonth("pat", "invoice-pat");
});

test("a new link costs what the AI used", async () => {
  await createSave("ana", { url: link(1) });
  expect(await titles("ana")).toEqual(["Described by AI"]);
  expect(await spent("ana")).toBe(900);
  expect(await db.select().from(aiUsage)).toMatchObject([
    {
      userId: "ana",
      task: "extract",
      model: "openai-compatible/test",
      inputTokens: 1000,
      outputTokens: 200,
      // 1,000 × $0.50 and 200 × $2, per million.
      micros: 900,
      charged: 900,
    },
  ]);
});

test("a link that's already described is free", async () => {
  await createSave("pat", { url: link(1) });
  await createSave("ana", { url: link(1) });
  expect(await spent("ana")).toBe(0);
});

test("a free account saves links from their page, without AI", async () => {
  await createSave("fay", { url: link(1) });
  // With words of your own, everyone's description is made separately.
  await createSave("fay", { url: link(2), text: "my words" });
  await runAfter();
  expect(web.asked).toBe(0);
  expect(await titles("fay")).toEqual(["Its page", "Its page"]);

  const [{ save }] = await listSaves("fay");
  const why = "Free accounts don't include AI.";
  await expect(summariseSave("fay", save.id)).rejects.toThrow(why);
  await expect(createSave("fay", { text: "no link" })).rejects.toThrow(why);
});

test("at zero only the AI stops, until the next paid month", async () => {
  // Less than one pollen left.
  await used({ userId: "ana", charged: PLAN - 99 });
  await createSave("ana", { url: link(1) });
  expect(web.asked).toBe(0);
  expect(await titles("ana")).toEqual(["Its page"]);
  await expect(createSave("ana", { text: "no link" })).rejects.toThrow(
    "Your pollen is used up",
  );

  await giveMonth("ana", "invoice-2");
  await createSave("ana", { url: link(2) });
  expect(web.asked).toBe(1);
});

test("a new month starts afresh, whatever was left", async () => {
  await used({ userId: "ana", charged: 1_000_000 });
  expect(await left("ana")).toBe(3_000_000);
  await shift("ana", 20);
  await giveMonth("ana", "invoice-2");
  expect(await left("ana")).toBe(PLAN);
  expect(await leftForEveryone()).toBe(2 * PLAN);
});

test("a month that ended leaves a free account", async () => {
  await shift("ana", 32);
  await createSave("ana", { url: link(1) });
  expect(web.asked).toBe(0);
  await expect(createSave("ana", { text: "no link" })).rejects.toThrow(
    "Free accounts don't include AI.",
  );
});

test("a month paid ahead waits for its day", async () => {
  const [{ endsAt }] = await db.select().from(aiMonth);
  await giveMonth("fay", "invoice-1", endsAt);
  expect(await left("fay")).toBe(0);
});

test("a month ends on the same day of the next one, if there is one", () => {
  for (const [from, to] of [
    ["2027-01-15", "2027-02-15"],
    ["2027-01-31", "2027-02-28"],
    ["2026-12-31", "2027-01-31"],
  ])
    expect(monthLater(new Date(from))).toEqual(new Date(to));
});

test("a payment only gives one month", async () => {
  const give = () => giveMonth("fay", "invoice-1");
  const results = await Promise.all([give(), give(), give()]);
  expect(results.filter(Boolean)).toHaveLength(1);
  expect(await left("fay")).toBe(PLAN);
});

test("people see whole pollen, rounded down", () => {
  expect(inUnits(PLAN)).toBe("40,000 pollen");
  expect(inUnits(PLAN - 1)).toBe("39,999 pollen");
});

test("an account is found by its username or email address", async () => {
  for (const name of ["Fay", " fay@example.com "])
    expect((await findAccount(name)).id).toBe("fay");
  await expect(findAccount("nobody")).rejects.toThrow("There's no account");
});

test("many calls at once can't all use the same pollen", async () => {
  await used({ userId: "ana", charged: PLAN - 50_000 });
  const start = () => startCall("ana", { task: "extract", model: "test" });
  const results = await Promise.allSettled(Array.from({ length: 10 }, start));
  const started = results.filter((r) => r.status === "fulfilled");
  // Each could cost 23,384, so the third is the last to fit in 50,000.
  expect(started).toHaveLength(3);
  expect(await left("ana")).toBe(0);

  // Once they're over, only what they used counts.
  for (const { value: finish } of started)
    await finish({ input: 1000, output: 200 });
  expect(await left("ana")).toBe(50_000 - 2700);
});

test("a call that was cut off stops counting", async () => {
  await startCall("ana", { task: "extract", model: "test" });
  expect(await spent("ana")).toBeGreaterThan(20_000);
  await db
    .update(aiUsage)
    .set({ createdAt: new Date(Date.now() - 11 * 60 * 1000) });
  expect(await spent("ana")).toBe(0);
  expect(await aiCosts()).toEqual([]);
});

test("a call that gets no answer costs nothing", async () => {
  web.answers = [401];
  await createSave("ana", { url: link(1) });
  expect(await titles("ana")).toEqual(["Its page"]);
  expect(await spent("ana")).toBe(0);
});

test("every answer counts, readable or not", async () => {
  web.answers = ["not JSON"];
  await createSave("ana", { url: link(1) });
  web.answers = ["not JSON", "still not"];
  await createSave("ana", { url: link(2) });
  expect(await spent("ana")).toBe(3600);
  expect(await aiCosts()).toMatchObject([
    { calls: 2, inputTokens: 4000, outputTokens: 800, cost: 0.0036 },
  ]);
});

test("imported links count for whoever imported them", async () => {
  await importFile(
    "ana",
    `<!DOCTYPE NETSCAPE-Bookmark-file-1><DL><DT><A HREF="${link(1)}">1</A></DL>`,
  );
  // Someone else's request describes it.
  web.after = [];
  await createSave("pat", { url: link(2), text: "my words" });
  await runAfter();
  expect(await titles("ana")).toEqual(["Described by AI"]);
  expect(await spent("ana")).toBe(900);
  // Once with the words, and once for everyone.
  expect(await spent("pat")).toBe(1800);
});

test("admins don't pay, but what they cost is recorded", async () => {
  await createSave("mo", { url: link(1) });
  expect(await titles("mo")).toEqual(["Described by AI"]);
  expect(await left("mo")).toBeNull();
  expect(await db.select().from(aiUsage)).toMatchObject([
    { userId: "mo", micros: 900, charged: 0 },
  ]);
});

test("turning the AI off keeps everything of yours from it", async () => {
  await setAiOff("ana", true);
  await createSave("ana", { url: link(1), text: "my words" });
  await runAfter();
  expect(web.asked).toBe(0);
  expect((await aiStanding("pat")).off).toBe(false);

  await setAiOff("ana", false);
  await createSave("ana", { url: link(2) });
  expect(web.asked).toBe(1);
});

test("the AI is for everyone until there's a plan, and still recorded", async () => {
  for (const name of ["PLAN_BUDGET", "PRICE_INPUT", "PRICE_OUTPUT"])
    vi.stubEnv(`AI_${name}`, "");
  await createSave("fay", { url: link(1) });
  expect(await titles("fay")).toEqual(["Described by AI"]);
  expect(await db.select().from(aiUsage)).toMatchObject([
    { userId: "fay", inputTokens: 1000, micros: null, charged: 0 },
  ]);
});

test("a mistake in the settings stops the AI instead of making it free", async () => {
  const save = () => createSave("fay", { url: link(1) });
  vi.stubEnv("AI_PLAN_BUDGET", "$4");
  await expect(save()).rejects.toThrow("AI_PLAN_BUDGET must be a number");
  vi.stubEnv("AI_PLAN_BUDGET", "40000");
  await expect(save()).rejects.toThrow("AI_PLAN_BUDGET must be from 0.01");
  vi.stubEnv("AI_PLAN_BUDGET", "4");
  vi.stubEnv("AI_PRICE_INPUT", "");
  await expect(save()).rejects.toThrow("AI_PLAN_BUDGET needs AI_PRICE_INPUT");
  expect(web.asked).toBe(0);
});

test("costs and payments stay on record when an account is deleted", async () => {
  await createSave("ana", { url: link(1) });
  expect(await leftForEveryone()).toBe(2 * PLAN - 900);
  await db.delete(user).where(eq(user.id, "ana"));
  expect(await aiCosts()).toMatchObject([{ calls: 1, cost: 0.0009 }]);
  expect(await db.select().from(aiMonth)).toHaveLength(2);
  // Nobody can use what Ana had left.
  expect(await leftForEveryone()).toBe(PLAN);
});
