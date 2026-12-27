import { beforeEach, expect, test, vi } from "vitest";
import { db } from "@/db";
import { user } from "@/db/schema";

// Creating an account with the form. The password is typed twice, as a typo in
// it would lock someone out of an account they just made.

vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
  cookies: async () => ({ set: () => {} }),
}));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`Redirected to ${to}`);
  },
}));
vi.stubEnv("BETTER_AUTH_URL", "https://kepthive.app");
vi.stubEnv("BETTER_AUTH_SECRET", "a-secret-only-for-this-test-0123456789");

// Better Auth reads the settings above when it loads, so load it after them.
const { authenticate } = await import("../actions");

const PASSWORD = "ana-password";

function signUp(typed: Record<string, string>) {
  const form = new FormData();
  const fields = {
    mode: "sign-up",
    name: "Ana",
    username: "ana",
    email: "ana@example.com",
    ...typed,
  };
  for (const [name, value] of Object.entries(fields)) form.set(name, value);
  return authenticate({}, form);
}

beforeEach(async () => {
  await db.delete(user);
});

test("the same password twice creates the account", async () => {
  await expect(
    signUp({ password: PASSWORD, "repeat-password": PASSWORD }),
  ).rejects.toThrow("Redirected to /honey");
  expect(await db.$count(user)).toBe(1);
});

test("they go back to the page they came from, never to another site", async () => {
  const passwords = { password: PASSWORD, "repeat-password": PASSWORD };
  await expect(signUp({ ...passwords, next: "/hive/bob" })).rejects.toThrow(
    /^Redirected to \/hive\/bob$/,
  );
  await db.delete(user);
  await expect(
    signUp({ ...passwords, next: "//evil.example" }),
  ).rejects.toThrow(/^Redirected to \/honey$/);
});

test.each([
  ["another one", { password: PASSWORD, "repeat-password": "ana-pasword" }],
  ["only one", { password: PASSWORD }],
])("%s creates nothing, and sends no password back", async (_, passwords) => {
  const { error, values } = await signUp(passwords as Record<string, string>);
  expect(error).toBe("The two passwords aren't the same.");
  // The form keeps the rest.
  expect(values).toEqual({
    mode: "sign-up",
    name: "Ana",
    username: "ana",
    email: "ana@example.com",
  });
  expect(await db.$count(user)).toBe(0);
});

test("a password that's too short is refused", async () => {
  const answer = await signUp({
    password: "short",
    "repeat-password": "short",
  });
  expect(answer.error).toMatch(/too short/i);
  expect(await db.$count(user)).toBe(0);
});
