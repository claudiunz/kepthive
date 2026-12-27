import { eq } from "drizzle-orm";
import { beforeEach, expect, test, vi } from "vitest";
import { db } from "@/db";
import { session, user, verification } from "@/db/schema";

// What Ana can change on her profile, and what someone else can't. Nothing is
// really emailed: the test reads what would have been.

const mail = vi.hoisted(() => ({
  sent: [] as { to: string; text: string }[],
  // What runs after the page is sent.
  after: [] as (() => Promise<void>)[],
}));
// The cookies of the browser that's asking.
const browser = vi.hoisted(() => ({ cookies: new Map<string, string>() }));

vi.mock("next/server", () => ({
  after: (task: () => Promise<void>) => mail.after.push(task),
}));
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
vi.stubGlobal("fetch", async (_: string, request: { body: string }) => {
  mail.sent.push(JSON.parse(request.body));
  return Response.json({ id: "1" });
});

vi.stubEnv("BETTER_AUTH_URL", "https://kepthive.app");
vi.stubEnv("BETTER_AUTH_SECRET", "a-secret-only-for-this-test-0123456789");
vi.stubEnv("EMAIL_FROM", "noreply@kepthive.app");

// Better Auth reads the settings above when it loads, so load it after them.
const { auth, getUser } = await import("./auth");
const { getPerson } = await import("./follows");
const { emailFor } = await import("./email-change");
const {
  confirmEmailAction,
  detailsAction,
  emailAction,
  passwordAction,
  requestResetAction,
  resetPasswordAction,
} = await import("@/app/actions");

const ANA = "ana@example.com";
const BOB = "bob@example.com";
const NEW = "ana@new.example";
const PASSWORD = "ana-password";
const NEW_PASSWORD = "ana-new-password";

const form = (values: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(values)) data.set(name, value);
  return data;
};

const signIn = (email: string, password = PASSWORD) =>
  auth.api.signInEmail({ body: { email, password } });

const ana = async () => {
  const [found] = await db.select().from(user).where(eq(user.id, anaId));
  return found;
};

const setDetails = (name: string, username: string) =>
  detailsAction({}, form({ name, username }));

const setPassword = (password: string, next = NEW_PASSWORD) =>
  passwordAction({}, form({ password, "new-password": next }));

async function runAfter() {
  for (const task of mail.after.splice(0)) await task();
}

/** Asks for a new email, and returns the answer. */
async function ask(email = NEW, password = PASSWORD) {
  const answer = await emailAction({}, form({ email, password }));
  await runAfter();
  return answer;
}

/** The tokens of the links that were emailed to an address. */
const tokensTo = (email: string) =>
  mail.sent
    .filter(({ to }) => to === email)
    .map(
      ({ text }) =>
        text.match(
          /^https:\/\/kepthive\.app\/(?:profile\/email|sign-in\/reset)\?token=([\w-]+)$/m,
        )?.[1] ?? "",
    );

const confirm = (token: string) => confirmEmailAction({}, form({ token }));

const DEAD_LINK = /expired, was already used, or was replaced/;
const CHANGED = "Redirected to /profile?password=changed";
const WRONG = "That isn't your current password.";

let anaId: string;

beforeEach(async () => {
  await db.delete(user);
  await db.delete(verification);
  mail.sent = [];
  mail.after = [];
  vi.stubEnv("RESEND_API_KEY", "re_test");
  await auth.api.signUpEmail({
    body: { name: "Bob", email: BOB, password: PASSWORD, username: "bob" },
  });
  browser.cookies.clear();
  const { user: made } = await auth.api.signUpEmail({
    body: { name: "Ana", email: ANA, password: PASSWORD, username: "ana" },
  });
  anaId = made.id;
  // The links to confirm these emails.
  mail.after = [];
});

test("a new name and username, which moves the public page", async () => {
  expect(await setDetails(" Ana María ", "Ana.Maria")).toEqual({
    message: "Saved.",
  });
  expect(await getPerson("ana.maria")).toMatchObject({
    id: anaId,
    name: "Ana María",
  });
  expect(await getPerson("ana")).toBeNull();
  // And it's what she signs in with.
  await expect(
    auth.api.signInUsername({
      body: { username: "ana.maria", password: PASSWORD },
    }),
  ).resolves.toBeTruthy();
});

test("the same username can change its capitals", async () => {
  await setDetails("Ana", "ANA");
  expect(await ana()).toMatchObject({
    username: "ana",
    displayUsername: "ANA",
  });
});

test.each([
  ["Ana", "BOB", /taken/],
  ["Ana", "a", /short/],
  ["Ana", "ana/maria", /invalid/i],
  ["Ana", " ", /Choose a username/],
  [" ", "ana", /Add your name/],
  ["A".repeat(81), "ana", /at most 80/],
])("%s, %s isn't allowed, and nothing changes", async (name, username, why) => {
  const answer = await setDetails(name, username);
  expect(answer.error).toMatch(why);
  // The form keeps what she typed.
  expect(answer.values).toMatchObject({ name, username });
  expect(await ana()).toMatchObject({ name: "Ana", username: "ana" });
});

test("a new password signs out other devices, not this one", async () => {
  const here = new Map(browser.cookies);
  browser.cookies.clear();
  await signIn(ANA);
  const other = new Map(browser.cookies);
  browser.cookies = here;

  await expect(setPassword(PASSWORD)).rejects.toThrow(CHANGED);
  expect((await getUser())?.id).toBe(anaId);
  browser.cookies = other;
  expect(await getUser()).toBeNull();
  await expect(signIn(ANA)).rejects.toThrow();
  await expect(signIn(ANA, NEW_PASSWORD)).resolves.toBeTruthy();
});

test("a new password needs the current one, and 8 characters", async () => {
  expect(await setPassword("a-guess")).toEqual({ error: WRONG });
  expect((await setPassword(PASSWORD, "short")).error).toMatch(/too short/i);
  await expect(signIn(ANA)).resolves.toBeTruthy();
});

test("a new email counts once its link is used, and only once", async () => {
  expect((await ask(" Ana@New.example ")).message).toContain(NEW);
  expect((await ana()).email).toBe(ANA);
  const [token] = tokensTo(NEW);
  // Opening the page doesn't change anything: some email apps open every link.
  expect(await emailFor(token)).toBe(NEW);
  expect((await ana()).email).toBe(ANA);

  // On another device, where she isn't signed in.
  browser.cookies.clear();
  expect((await confirm(token)).message).toMatch(/is changed/);
  expect(await ana()).toMatchObject({ email: NEW, emailVerified: true });
  await expect(signIn(ANA)).rejects.toThrow();
  await expect(signIn(NEW)).resolves.toBeTruthy();
  expect((await confirm(token)).error).toMatch(DEAD_LINK);
});

test("a new email needs the password", async () => {
  const answer = await ask(NEW, "a-guess");
  expect(answer).toEqual({ error: WRONG, values: { email: NEW } });
  expect(mail.sent).toEqual([]);
});

test("Better Auth's own API can't change the email without it", async () => {
  const cookie = [...browser.cookies].map((c) => c.join("=")).join("; ");
  for (const [path, body] of [
    ["change-email", { newEmail: NEW }],
    ["update-user", { email: NEW }],
  ] as const) {
    const response = await auth.handler(
      new Request(`https://kepthive.app/api/auth/${path}`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "https://kepthive.app",
          cookie,
        },
        body: JSON.stringify(body),
      }),
    );
    expect(response.status).toBe(400);
  }
  expect((await ana()).email).toBe(ANA);
});

test("the old address is warned, and a new password stops the change", async () => {
  await ask();
  const warning = mail.sent.find(({ to }) => to === ANA);
  expect(warning?.text).toContain("https://kepthive.app/sign-in/forgot");
  // It doesn't hold the link, or where the account is going.
  expect(warning?.text).not.toContain("token=");
  const [token] = tokensTo(NEW);

  mail.sent = [];
  await requestResetAction({}, form({ email: ANA }));
  await runAfter();
  await expect(
    resetPasswordAction(
      {},
      form({ token: tokensTo(ANA)[0], password: NEW_PASSWORD }),
    ),
  ).rejects.toThrow("Redirected to");
  expect((await confirm(token)).error).toMatch(DEAD_LINK);
  expect((await ana()).email).toBe(ANA);
});

test("changing the password on the profile cancels links too", async () => {
  await requestResetAction({}, form({ email: ANA }));
  await ask();
  const [reset] = tokensTo(ANA);
  await expect(setPassword(PASSWORD)).rejects.toThrow(CHANGED);
  expect((await confirm(tokensTo(NEW)[0])).error).toMatch(DEAD_LINK);
  expect(
    (await resetPasswordAction({}, form({ token: reset, password: PASSWORD })))
      .error,
  ).toMatch(/expired/);
});

test("password links sent to the old address stop working", async () => {
  await requestResetAction({}, form({ email: ANA }));
  await ask();
  const [reset] = tokensTo(ANA);
  await confirm(tokensTo(NEW)[0]);
  expect(
    (
      await resetPasswordAction(
        {},
        form({ token: reset, password: "stolen-1" }),
      )
    ).error,
  ).toMatch(/expired/);
});

test("only the newest link works, so a typo can be corrected", async () => {
  await ask("typo@new.example");
  await ask();
  expect((await confirm(tokensTo("typo@new.example")[0])).error).toMatch(
    DEAD_LINK,
  );
  expect((await confirm(tokensTo(NEW)[0])).message).toMatch(/is changed/);
});

test("a link stops working after an hour", async () => {
  await ask();
  await db.update(verification).set({ expiresAt: new Date(Date.now() - 1) });
  const [token] = tokensTo(NEW);
  expect(await emailFor(token)).toBeNull();
  expect((await confirm(token)).error).toMatch(DEAD_LINK);
  expect((await ana()).email).toBe(ANA);
});

test("asking doesn't tell whether an email has an account", async () => {
  const free = await ask();
  mail.sent = [];
  const taken = await ask(BOB);
  expect(taken.message).toBe(free.message?.replace(NEW, BOB));
  expect(mail.sent.map(({ to }) => to)).toEqual([ANA]);
});

test("an email that was taken meanwhile isn't changed to", async () => {
  await ask();
  await db.update(user).set({ email: NEW }).where(eq(user.email, BOB));
  expect((await confirm(tokensTo(NEW)[0])).error).toMatch(/already has/);
  expect((await ana()).email).toBe(ANA);
});

test("nobody can fill an inbox, even by cancelling", async () => {
  for (let i = 0; i < 3; i++) {
    expect((await ask()).error).toBeUndefined();
    await expect(setPassword(PASSWORD, PASSWORD)).rejects.toThrow(CHANGED);
  }
  expect((await ask()).error).toMatch(/Try again in an hour/);
  expect(tokensTo(NEW)).toHaveLength(3);
});

test("the token isn't stored, and the emails hold no name", async () => {
  await setDetails("Win at spam.example", "spam.example");
  await ask();
  const stored = JSON.stringify(await db.select().from(verification));
  expect(stored).not.toContain(tokensTo(NEW)[0]);
  expect(JSON.stringify(mail.sent)).not.toContain("spam.example");
});

test("without email, it changes straight away", async () => {
  vi.stubEnv("RESEND_API_KEY", "");
  expect((await ask(NEW, "a-guess")).error).toBe(WRONG);
  expect((await ask(BOB)).error).toMatch(/already has an account/);
  expect((await ask(ANA)).error).toMatch(/already your email/);
  expect((await ask("ana")).error).toMatch(/look like an email/);
  expect(await ask()).toEqual({ message: "Your email is changed." });
  expect(await ana()).toMatchObject({ email: NEW, emailVerified: false });
  expect(mail.sent).toEqual([]);
});

test("signed out, nothing can be changed", async () => {
  await db.delete(session);
  for (const action of [detailsAction, emailAction, passwordAction])
    await expect(action({}, form({}))).rejects.toThrow("/sign-in");
});
