import { beforeEach, expect, test, vi } from "vitest";
import { db } from "@/db";
import { apiKey, user, verification } from "@/db/schema";

// Someone guessing Ana's password, on the sign-in page and through the API.

// The browser that's asking: its cookies, and the network it's on.
const browser = vi.hoisted(() => ({
  cookies: new Map<string, string>(),
  ip: "192.0.2.1",
}));

vi.mock("next/headers", () => ({
  headers: async () =>
    new Headers({
      "x-forwarded-for": browser.ip,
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

// Better Auth reads the settings above when it loads, so load it after them.
const { auth } = await import("./auth");
const { authenticate, createApiKeyAction, setUpTwoFactorAction } = await import(
  "@/app/actions"
);

const ANA = "ana@example.com";
const PASSWORD = "ana-password";
const IN = "Redirected to /library";
const REFUSED = /Too many wrong passwords/;

const form = (values: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(values)) data.set(name, value);
  return data;
};

const signIn = (password = PASSWORD, login = "ana") =>
  authenticate(
    {},
    form({ mode: "sign-in", login, password, next: "/library" }),
  );

const signInByApi = (password: string) =>
  auth.handler(
    new Request("https://kepthive.app/api/auth/sign-in/email", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "https://kepthive.app",
        "x-forwarded-for": browser.ip,
      },
      body: JSON.stringify({ email: ANA, password }),
    }),
  );

/** Wrong passwords, all sent at once. Returns how many were refused unchecked. */
async function guess(times: number, login = "ana") {
  const answers = await Promise.all(
    Array.from({ length: times }, (_, i) => signIn(`a-guess-${i}`, login)),
  );
  return answers.filter((a) => REFUSED.test(a.error ?? "")).length;
}

/**
 * As if there were many more wrong passwords like those so far. Really checking
 * each one is slow on purpose.
 */
async function repeatGuesses(times: number) {
  const rows = await db.select().from(verification);
  await db.insert(verification).values(
    rows.flatMap((row) =>
      Array.from({ length: times - 1 }, () => ({
        ...row,
        id: crypto.randomUUID(),
      })),
    ),
  );
}

/** Guesses from as many networks as it takes to use up Ana's account limit. */
async function guessFromEverywhere() {
  await guess(1);
  await repeatGuesses(100);
  browser.ip = "198.51.100.99";
}

beforeEach(async () => {
  await db.delete(user);
  await db.delete(verification);
  browser.cookies.clear();
  browser.ip = "192.0.2.1";
  await auth.api.signUpEmail({
    body: { name: "Ana", email: ANA, password: PASSWORD, username: "ana" },
  });
  browser.cookies.clear();
});

test("one network gets 20 wrong passwords, whatever the account", async () => {
  await guess(1);
  await guess(1, "ben@example.com");
  await repeatGuesses(9);
  // 18 so far. Sent at once, no more than 2 of these get through.
  expect(await guess(4)).toBeGreaterThanOrEqual(2);
  await guess(2);
  expect((await signIn()).error).toMatch(REFUSED);
  expect((await signInByApi(PASSWORD)).status).toBe(429);

  // Ana, at home, isn't affected.
  browser.ip = "203.0.113.7";
  await expect(signIn()).rejects.toThrow(IN);
});

test("wrong passwords through the API count too", async () => {
  expect((await signInByApi("a-guess")).status).toBe(401);
  await repeatGuesses(20);
  expect((await signInByApi(PASSWORD)).status).toBe(429);
  expect((await signIn()).error).toMatch(REFUSED);
});

test("one account gets 100 wrong passwords an hour, from anywhere", async () => {
  await guessFromEverywhere();
  expect((await signIn()).error).toMatch(REFUSED);
  await expect(signIn(PASSWORD, ANA)).rejects.toThrow(IN);
});

test("setting a new password by email clears the account's limit", async () => {
  await guessFromEverywhere();
  const [{ id }] = await db.select({ id: user.id }).from(user);
  await db.insert(verification).values({
    id: "1",
    identifier: "reset-password:a-token",
    value: id,
    expiresAt: new Date(Date.now() + 60_000),
  });
  await auth.api.resetPassword({
    body: { token: "a-token", newPassword: "ana-new-password" },
  });
  await expect(signIn("ana-new-password")).rejects.toThrow(IN);
});

test("right passwords don't count", async () => {
  await expect(signIn()).rejects.toThrow(IN);
  expect((await signInByApi(PASSWORD)).status).toBe(200);
  expect(await db.$count(verification)).toBe(0);
});

test("what was typed isn't stored as it is", async () => {
  await guess(1, "my_secret_password");
  const stored = JSON.stringify(await db.select().from(verification));
  expect(stored).toContain("wrong-password:account:");
  expect(stored).not.toContain("my_secret");
});

test("an open laptop can't be used to guess the password", async () => {
  await expect(signIn()).rejects.toThrow(IN);
  await setUpTwoFactorAction({}, form({ password: "a-guess" }));
  await repeatGuesses(20);
  const answer = await setUpTwoFactorAction({}, form({ password: PASSWORD }));
  expect(answer.error).toMatch(REFUSED);
  expect(answer.setup).toBeUndefined();
});

test("creating an API key needs the password", async () => {
  await expect(signIn()).rejects.toThrow(IN);
  const create = (password: string) =>
    createApiKeyAction({}, form({ name: "Muse", access: "read", password }));

  const refused = await create("a-guess");
  expect(refused.error).toMatch(/current password/);
  expect(JSON.stringify(refused)).not.toContain("a-guess");
  expect(await db.$count(apiKey)).toBe(0);

  expect((await create(PASSWORD)).values?.key).toMatch(/^kh_/);
  expect(await db.$count(apiKey)).toBe(1);
});
