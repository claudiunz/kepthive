import { eq, sql } from "drizzle-orm";
import { beforeEach, expect, test, vi } from "vitest";
import { db } from "@/db";
import { session, user, verification } from "@/db/schema";

// Who can set a new password for Ana's account, and what they learn by trying.
// Nothing is really emailed: the test reads what would have been.

const mail = vi.hoisted(() => ({
  sent: [] as { to: string; text: string }[],
  // What runs after the page is sent.
  after: [] as (() => Promise<void>)[],
  down: false,
}));

vi.mock("next/server", () => ({
  after: (task: () => Promise<void>) => mail.after.push(task),
}));
vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
  cookies: async () => ({ set: () => {} }),
}));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`Redirected to ${to}`);
  },
}));
vi.stubGlobal("fetch", async (_: string, request: { body: string }) => {
  if (mail.down) return new Response("Domain not verified", { status: 403 });
  mail.sent.push(JSON.parse(request.body));
  return Response.json({ id: "1" });
});

vi.stubEnv("BETTER_AUTH_URL", "https://kepthive.app");
vi.stubEnv("BETTER_AUTH_SECRET", "a-secret-only-for-this-test-0123456789");
vi.stubEnv("RESEND_API_KEY", "re_test");
vi.stubEnv("EMAIL_FROM", "noreply@kepthive.app");

// Better Auth reads the settings above when it loads, so load it after them.
const { auth } = await import("./auth");
const { requestResetAction, resetPasswordAction } = await import(
  "@/app/actions"
);

const ANA = "ana@example.com";
const OLD = "old-password";
const NEW = "new-password";

const form = (values: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(values)) data.set(name, value);
  return data;
};

async function runAfter() {
  for (const task of mail.after.splice(0)) await task();
}

/** Presses "Email me a link". */
async function ask(email = ANA) {
  const answer = await requestResetAction({}, form({ email }));
  await runAfter();
  return answer;
}

const tokenIn = (text: string) =>
  text.match(/^https:\/\/kepthive\.app\/sign-in\/reset\?token=(\w+)$/m)?.[1] ??
  "";

const setPassword = (token: string, password = NEW) =>
  resetPasswordAction({}, form({ token, password }));

const signIn = (password: string) =>
  auth.api.signInEmail({ body: { email: ANA, password } });

const CHANGED = "Redirected to /sign-in?reset=done";
const DEAD_LINK = { error: "This link has expired or was already used." };

beforeEach(async () => {
  await db.delete(user);
  await db.delete(verification);
  mail.sent = [];
  mail.after = [];
  mail.down = false;
  await auth.api.signUpEmail({
    body: { name: "Ana", email: ANA, password: OLD, username: "ana" },
  });
  // The link to confirm her email.
  mail.after = [];
});

test("an emailed link sets a new password, and only once", async () => {
  await ask();
  expect(mail.sent.map((email) => email.to)).toEqual([ANA]);
  const token = tokenIn(mail.sent[0].text);

  await expect(setPassword(token)).rejects.toThrow(CHANGED);
  await expect(signIn(OLD)).rejects.toThrow();
  await expect(signIn(NEW)).resolves.toBeTruthy();
  expect(await setPassword(token, "another-one")).toEqual(DEAD_LINK);
});

test("a new password signs out everyone and cancels the other links", async () => {
  await ask();
  await ask();
  const [first, second] = mail.sent.map((email) => tokenIn(email.text));
  expect(await db.$count(session)).toBeGreaterThan(0);

  await expect(setPassword(second)).rejects.toThrow(CHANGED);
  expect(await db.$count(session)).toBe(0);
  expect(await setPassword(first)).toEqual(DEAD_LINK);
});

test("a link stops working after an hour", async () => {
  await ask();
  const [{ expiresAt }] = await db.select().from(verification);
  const minutes = (expiresAt.getTime() - Date.now()) / 60_000;
  expect(minutes).toBeGreaterThan(59);
  expect(minutes).toBeLessThanOrEqual(60);

  await db.update(verification).set({ expiresAt: new Date(Date.now() - 1) });
  expect(await setPassword(tokenIn(mail.sent[0].text))).toEqual(DEAD_LINK);
  await expect(signIn(OLD)).resolves.toBeTruthy();
});

test("a password that's too short leaves the link working", async () => {
  await ask();
  const token = tokenIn(mail.sent[0].text);
  expect((await setPassword(token, "short")).error).toMatch(/too short/i);
  await expect(setPassword(token)).rejects.toThrow(CHANGED);
});

test("asking doesn't tell whether an email has an account", async () => {
  const known = await requestResetAction({}, form({ email: ANA }));
  // Emailed only after the answer, so the time it takes doesn't tell either.
  expect(mail.sent).toEqual([]);
  await runAfter();
  expect(mail.sent).toHaveLength(1);

  expect(await ask("nobody@example.com")).toEqual(known);
  mail.down = true;
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  expect(await ask()).toEqual(known);
  expect(log).toHaveBeenCalledOnce();
  log.mockRestore();
  expect(mail.sent).toHaveLength(1);
});

test("nobody can fill an inbox", async () => {
  for (let i = 0; i < 5; i++) await ask();
  expect(mail.sent).toHaveLength(3);
});

test("a forged address in the request doesn't change the link", async () => {
  await auth.handler(
    new Request("https://evil.example/api/auth/request-password-reset", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        host: "evil.example",
        "x-forwarded-host": "evil.example",
      },
      body: JSON.stringify({ email: ANA }),
    }),
  );
  await runAfter();
  expect(mail.sent).toHaveLength(1);
  expect(mail.sent[0].text).not.toContain("evil.example");
  expect(tokenIn(mail.sent[0].text)).not.toBe("");
});

test("the email holds nothing its owner didn't write", async () => {
  await db
    .update(user)
    .set({ name: "Win at spam.example", username: "spam.example" })
    .where(eq(user.email, ANA));
  await ask();
  expect(JSON.stringify(mail.sent)).not.toContain("spam.example");
});

test("without email, the link from the README works", async () => {
  vi.stubEnv("RESEND_API_KEY", "");
  expect((await ask()).error).toBe("This Kepthive can't send emails.");
  vi.stubEnv("RESEND_API_KEY", "re_test");
  expect(mail.sent).toEqual([]);

  // The same statement as under "Passwords" in the README.
  const { rows } = await db.execute<{ link: string }>(
    sql`insert into verification (id, identifier, value, expires_at) select gen_random_uuid(), 'reset-password:' || gen_random_uuid(), id, now() at time zone 'utc' + interval '1 hour' from "user" where email = ${ANA} returning replace(identifier, 'reset-password:', '/sign-in/reset?token=') as link`,
  );
  const token = rows[0].link.split("token=")[1];
  await expect(setPassword(token)).rejects.toThrow(CHANGED);
  await expect(signIn(NEW)).resolves.toBeTruthy();
});
