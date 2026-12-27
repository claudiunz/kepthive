import { eq, getTableName, is, like } from "drizzle-orm";
import { PgTable } from "drizzle-orm/pg-core";
import { beforeEach, expect, test, vi } from "vitest";
import { db } from "@/db";
import * as schema from "@/db/schema";
import { appCode } from "@/test/authenticator";

// Deleting Ana's account leaves nothing of hers, and everything of Bob's.

// The cookies of the browser that's asking.
const browser = vi.hoisted(() => ({ cookies: new Map<string, string>() }));

vi.mock("next/server", () => ({ after: () => {} }));
vi.mock("next/headers", () => ({
  headers: async () =>
    new Headers({
      cookie: [...browser.cookies]
        .map(([name, value]) => `${name}=${encodeURIComponent(value)}`)
        .join("; "),
    }),
  cookies: async () => ({
    set: (name: string, value: string, options?: { maxAge?: number }) => {
      if (value && options?.maxAge !== 0) browser.cookies.set(name, value);
      else browser.cookies.delete(name);
    },
  }),
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`Redirected to ${to}`);
  },
}));

vi.stubEnv("BETTER_AUTH_URL", "https://kepthive.app");
vi.stubEnv("BETTER_AUTH_SECRET", "a-secret-only-for-this-test-0123456789");
vi.stubEnv("EMAIL_FROM", "noreply@kepthive.app");
vi.stubEnv("RESEND_API_KEY", "re_test");

// Better Auth reads the settings above when it loads, so load it after them.
const { auth, getUser } = await import("./auth");
const { createApiKey } = await import("./api-keys");
const { askEmailChange } = await import("./email-change");
const { toggleFollow } = await import("./follows");
const { setUp, turnOn } = await import("./two-factor");
const { deleteAccountAction } = await import("@/app/actions");

const {
  aiMonth,
  aiUsage,
  category,
  contribution,
  draft,
  extraction,
  follow,
  item,
  note,
  project,
  save,
  session,
  user,
  verification,
  vote,
} = schema;

const PASSWORD = "a-long-password";
const DELETED = "Redirected to /sign-in?deleted=done";

const deleteWith = (password: string, code?: string) => {
  const form = new FormData();
  form.set("password", password);
  if (code !== undefined) form.set("code", code);
  return deleteAccountAction({}, form);
};

const signUp = async (name: string) => {
  const made = await auth.api.signUpEmail({
    body: {
      name,
      email: `${name}@example.com`,
      username: name,
      password: PASSWORD,
    },
  });
  await db
    .update(schema.user)
    .set({ emailVerified: true })
    .where(eq(schema.user.id, made.user.id));
  return made.user.id;
};

/** Something of everything an account can have, on the same link. */
async function fill(userId: string, itemId: string) {
  const [jar] = await db
    .insert(project)
    .values({ userId, name: "Jar", slug: "jar" })
    .returning();
  const [saved] = await db
    .insert(save)
    .values({ userId, itemId, projectId: jar.id, note: "Private" })
    .returning();
  await db.insert(extraction).values({
    saveId: saved.id,
    kind: "summary",
    content: "Private",
    extractor: "test",
  });
  await db.insert(note).values({ userId, title: "Note", body: "Private" });
  await db.insert(draft).values({ userId, note: "Private" });
  await db.insert(aiUsage).values({ userId, task: "extract", model: "test" });
  await db.insert(aiMonth).values({
    userId,
    reference: crypto.randomUUID(),
    micros: 1,
    startsAt: new Date(),
    endsAt: new Date(),
  });
  await createApiKey(userId, "Script", "full");
  const [shared] = await db
    .insert(contribution)
    .values({ userId, itemId, kind: "tip", body: "Shared" })
    .returning();
  return shared.id;
}

/** The tables that mention something, whatever the column. */
async function tablesWith(text: string) {
  const found: string[] = [];
  for (const table of Object.values(schema)) {
    if (!is(table, PgTable)) continue;
    const rows = await db.select().from(table);
    if (JSON.stringify(rows).includes(text)) found.push(getTableName(table));
  }
  return found;
}

let ana: string;
let bob: string;

beforeEach(async () => {
  await db.delete(user);
  await db.delete(verification);
  await db.delete(aiMonth);
  await db.delete(aiUsage);
  await db.delete(item);

  const [topic] = await db.select().from(category).limit(1);
  const [link] = await db
    .insert(item)
    .values({
      url: "https://example.com/tool",
      domain: "example.com",
      type: "tool",
      title: "A tool",
      summary: "What it does",
      categoryId: topic.id,
    })
    .returning();

  bob = await signUp("bob");
  browser.cookies.clear();
  ana = await signUp("ana");
  const anaShared = await fill(ana, link.id);
  const bobShared = await fill(bob, link.id);
  await db.insert(vote).values([
    { userId: ana, contributionId: bobShared },
    { userId: bob, contributionId: anaShared },
  ]);
  await toggleFollow(ana, "user", bob);
  await toggleFollow(bob, "user", ana);
  await askEmailChange(
    { id: ana, email: "ana@example.com" },
    "ana@new.example",
  );
  await auth.api.requestPasswordReset({ body: { email: "ana@example.com" } });
});

test("nothing says who she was, and she's signed out", async () => {
  expect(await tablesWith(ana)).toContain("verification");
  await expect(deleteWith(PASSWORD)).rejects.toThrow(DELETED);

  expect(await tablesWith(ana)).toEqual([]);
  expect(await tablesWith("ana@")).toEqual([]);
  expect(browser.cookies.size).toBe(0);
  expect(await getUser()).toBeNull();
  await expect(
    auth.api.signInEmail({
      body: { email: "ana@example.com", password: PASSWORD },
    }),
  ).rejects.toThrow();
});

test("what others have stays, and so do links and costs", async () => {
  await expect(deleteWith(PASSWORD)).rejects.toThrow(DELETED);

  expect(await db.select().from(user)).toMatchObject([{ id: bob }]);
  for (const table of [save, note, draft, project, contribution, session])
    expect(await db.select().from(table)).toMatchObject([{ userId: bob }]);
  expect(await db.$count(extraction)).toBe(1);
  expect(await db.$count(item)).toBe(1);
  // Bob's follow of Ana and vote for her tip went with her.
  expect(await db.$count(follow)).toBe(0);
  expect(await db.$count(vote)).toBe(0);
  for (const record of [aiUsage, aiMonth]) {
    const owners = (await db.select().from(record)).map((r) => r.userId);
    expect(owners).toHaveLength(2);
    expect(owners).toEqual(expect.arrayContaining([bob, null]));
  }
});

test("her email and username are free again", async () => {
  await expect(deleteWith(PASSWORD)).rejects.toThrow(DELETED);
  const again = await signUp("ana");
  expect(again).not.toBe(ana);
  expect(await db.$count(save, eq(save.userId, again))).toBe(0);
});

test("a wrong password deletes nothing", async () => {
  expect(await deleteWith("a-guess")).toEqual({
    error: "That isn't your current password.",
  });
  expect(await db.$count(user)).toBe(2);
  expect((await getUser())?.id).toBe(ana);
});

/** Ana turns on two-factor sign-in. */
async function useTwoFactor() {
  const setup = await setUp(PASSWORD);
  await turnOn({ id: ana }, appCode(setup.secret));
  // The app shows another code by now, but tests can't wait for it.
  await db
    .delete(verification)
    .where(like(verification.identifier, "used-code:%"));
  return setup;
}

test("with two-factor sign-in, it needs a code from her app too", async () => {
  const { secret } = await useTwoFactor();
  for (const code of [undefined, "", "abc", appCode(secret, 10)])
    expect((await deleteWith(PASSWORD, code)).error).toMatch(/isn't right/);
  // And a code doesn't replace the password.
  expect((await deleteWith("a-guess", appCode(secret))).error).toMatch(
    /current password/,
  );
  expect(await db.$count(user)).toBe(2);

  await expect(deleteWith(PASSWORD, appCode(secret))).rejects.toThrow(DELETED);
  expect(await tablesWith(ana)).toEqual([]);
});

test("a backup code works instead", async () => {
  const { backupCodes } = await useTwoFactor();
  expect((await deleteWith(PASSWORD, "wrong-code1")).error).toMatch(
    /backup code isn't right/,
  );
  await expect(deleteWith(PASSWORD, backupCodes[0])).rejects.toThrow(DELETED);
  expect(await db.$count(user)).toBe(1);
});

test("codes can't be guessed: wrong ones count like wrong passwords", async () => {
  const { secret } = await useTwoFactor();
  await deleteWith(PASSWORD, "000000x");
  const wrong = await db
    .select()
    .from(verification)
    .where(like(verification.identifier, "wrong-password:account:%"));
  expect(wrong).toHaveLength(1);
  // As if she had tried 100.
  await db.insert(verification).values(
    Array.from({ length: 99 }, () => ({
      ...wrong[0],
      id: crypto.randomUUID(),
    })),
  );
  expect((await deleteWith(PASSWORD, appCode(secret))).error).toMatch(
    /Too many wrong/,
  );
  expect(await db.$count(user)).toBe(2);
});

test("signed out, there's nothing to delete", async () => {
  browser.cookies.clear();
  await expect(deleteWith(PASSWORD)).rejects.toThrow("Redirected to /sign-in");
  expect(await db.$count(user)).toBe(2);
});

test("Better Auth's own API can't delete it without the password", async () => {
  const response = await auth.handler(
    new Request("https://kepthive.app/api/auth/delete-user", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "https://kepthive.app",
        cookie: [...browser.cookies].map((c) => c.join("=")).join("; "),
      },
      body: "{}",
    }),
  );
  expect(response.status).toBe(404);
  expect(await db.$count(user)).toBe(2);
});
