import { eq } from "drizzle-orm";
import { beforeEach, expect, test, vi } from "vitest";
import { db } from "@/db";
import {
  apiKey,
  assistant,
  category,
  contribution,
  follow,
  item,
  oauthClient,
  user,
  verification,
  vote,
} from "@/db/schema";

// Someone signs up with Ana's email. What they can do with it, and what's left
// of them once Ana takes the account over. Nothing is really emailed.

const mail = vi.hoisted(() => ({
  sent: [] as { to: string; text: string }[],
  // What runs after the page is sent.
  after: [] as (() => Promise<void>)[],
}));
// The cookies of the browser that's asking.
const browser = vi.hoisted(() => ({ cookies: new Map<string, string>() }));

const cookieHeader = () =>
  [...browser.cookies]
    .map(([name, value]) => `${name}=${encodeURIComponent(value)}`)
    .join("; ");

vi.mock("next/server", () => ({
  after: (task: () => Promise<void>) => mail.after.push(task),
}));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ cookie: cookieHeader() }),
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

const SITE = "https://kepthive.app";
vi.stubEnv("BETTER_AUTH_URL", SITE);
vi.stubEnv("BETTER_AUTH_SECRET", "a-secret-only-for-this-test-0123456789");
vi.stubEnv("EMAIL_FROM", "noreply@kepthive.app");
vi.stubEnv("AI_PROVIDER", "none");
vi.stubEnv("SITE_FILTER_URL", "off");
vi.stubEnv("ADULT_FILTER_URL", "off");

// Better Auth reads the settings above when it loads, so load it after them.
const { auth, getUser } = await import("./auth");
const { createApiKey } = await import("./api-keys");
const { connectAssistant } = await import("./assistants");
const { offerToShare } = await import("./sharing");
const { POST: shareByApi } = await import("@/app/api/contributions/route");
const {
  authenticate,
  confirmOwnEmailAction,
  contributeAction,
  createApiKeyAction,
  emailAction,
  followAction,
  requestResetAction,
  resetPasswordAction,
  sendConfirmLinkAction,
  setUpTwoFactorAction,
  suggestCategoryAction,
  voteAction,
} = await import("@/app/actions");

const ANA = "ana@example.com";
const BOB = "bob@example.com";
const PASSWORD = "a-password";
const NEW_PASSWORD = "ana-new-password";
const FIRST = /Confirm your email first/;
const DEAD_LINK = /expired, was already used, or is for another account/;

const form = (values: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(values)) data.set(name, value);
  return data;
};

const signUp = async (email: string, username: string) => {
  browser.cookies.clear();
  const made = await auth.api.signUpEmail({
    body: { name: username, email, password: PASSWORD, username },
  });
  return made.user.id;
};

const signIn = async (email: string, password = PASSWORD) => {
  browser.cookies.clear();
  await auth.api.signInEmail({ body: { email, password } });
};

async function runAfter() {
  for (const task of mail.after.splice(0)) await task();
}

const isVerified = async (id: string) => {
  const [found] = await db.select().from(user).where(eq(user.id, id));
  return found.emailVerified;
};

/** The tokens of the links of a kind that were emailed to an address. */
const tokensTo = (email: string, page = "profile/confirm") =>
  mail.sent
    .filter(({ to, text }) => to === email && text.includes(`${page}?token=`))
    .map(({ text }) => text.match(/\?token=([\w-]+)$/m)?.[1] ?? "");

const confirm = (token: string) => confirmOwnEmailAction({}, form({ token }));

const share = () => contributeAction(linkId, {}, form({ kind: "pick" }));

const shareWithKey = (key: string) =>
  shareByApi(
    new Request(`${SITE}/api/contributions`, {
      method: "POST",
      headers: { authorization: `Bearer ${key}` },
      body: JSON.stringify({
        item: { url: "https://example.com/tool", title: "A tool" },
        kind: "tip",
        body: "As Ana",
      }),
    }),
  );

const addKey = () =>
  createApiKeyAction(
    {},
    form({ name: "Script", access: "full", password: PASSWORD }),
  );

/** Ana uses "Forgot password?" and opens the link in her inbox. */
async function takeOver() {
  browser.cookies.clear();
  await requestResetAction({}, form({ email: ANA }));
  await runAfter();
  const token = tokensTo(ANA, "sign-in/reset").at(-1) ?? "";
  await expect(
    resetPasswordAction({}, form({ token, password: NEW_PASSWORD })),
  ).rejects.toThrow("Redirected to /sign-in?reset=done");
}

let bobId: string;
let anaId: string;
let linkId: string;

beforeEach(async () => {
  for (const table of [user, verification, item, oauthClient])
    await db.delete(table);
  mail.sent = [];
  mail.after = [];
  vi.stubEnv("RESEND_API_KEY", "re_test");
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
      describedAt: new Date(),
    })
    .returning();
  linkId = link.id;
  bobId = await signUp(BOB, "bob");
  // Signed up by someone else, who is signed in from here on.
  anaId = await signUp(ANA, "ana");
  await runAfter();
});

test("before confirming, nothing can be done that others see", async () => {
  const [tip] = await db
    .insert(contribution)
    .values({ userId: bobId, itemId: linkId, kind: "tip", body: "Bob's" })
    .returning();

  expect((await share()).error).toMatch(FIRST);
  expect(
    (
      await suggestCategoryAction(
        {},
        form({ name: "Candles", description: "Making candles at home" }),
      )
    ).error,
  ).toMatch(FIRST);
  // These buttons can't show an error.
  await expect(voteAction(tip.id)).rejects.toThrow("Redirected to /profile");
  await expect(followAction("user", bobId)).rejects.toThrow(
    "Redirected to /profile",
  );
  expect(await offerToShare(anaId, linkId)).toBeUndefined();

  expect(await db.$count(contribution)).toBe(1);
  expect(await db.$count(vote)).toBe(0);
  expect(await db.$count(follow)).toBe(0);
});

test("a key made before this can't share either", async () => {
  const answer = await shareWithKey(await createApiKey(anaId, "Old", "full"));
  expect(answer.status).toBe(400);
  expect((await answer.json()).error).toMatch(FIRST);
  expect(await db.$count(contribution)).toBe(0);
});

test("nor can it add what a new password doesn't stop", async () => {
  expect((await addKey()).error).toMatch(FIRST);
  expect(
    (await setUpTwoFactorAction({}, form({ password: PASSWORD }))).error,
  ).toMatch(FIRST);
  const byApi = await auth.handler(
    new Request(`${SITE}/api/auth/two-factor/enable`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: SITE,
        cookie: cookieHeader(),
      },
      body: JSON.stringify({ password: PASSWORD }),
    }),
  );
  expect(byApi.status).toBe(403);
});

test("the API can't say that an email is confirmed", async () => {
  for (const [path, body] of [
    [
      "sign-up/email",
      {
        name: "Eve",
        email: "eve@example.com",
        password: PASSWORD,
        username: "eve",
        emailVerified: true,
      },
    ],
    ["update-user", { emailVerified: true }],
  ] as const)
    await auth.handler(
      new Request(`${SITE}/api/auth/${path}`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: SITE,
          cookie: cookieHeader(),
        },
        body: JSON.stringify(body),
      }),
    );
  const verified = await db.$count(user, eq(user.emailVerified, true));
  expect(verified).toBe(0);
});

test("the link sent at sign-up opens everything, and works once", async () => {
  const [token] = tokensTo(ANA);
  expect(await confirm(token)).toEqual({});
  expect(await isVerified(anaId)).toBe(true);
  expect(await isVerified(bobId)).toBe(false);
  expect((await confirm(token)).error).toMatch(DEAD_LINK);

  expect(await offerToShare(anaId, linkId)).toBeDefined();
  expect((await share()).message).toBe("Shared.");
  await followAction("user", bobId);
  const { values } = await addKey();
  expect((await shareWithKey(values?.key ?? "")).status).toBe(201);
});

test("opening a link someone else caused doesn't confirm it for them", async () => {
  const [token] = tokensTo(ANA);
  // Signed out, and signed in to another account.
  browser.cookies.clear();
  await expect(confirm(token)).rejects.toThrow("Redirected to /sign-in");
  await signIn(BOB);
  expect((await confirm(token)).error).toMatch(DEAD_LINK);
  expect(await isVerified(anaId)).toBe(false);
  expect(await isVerified(bobId)).toBe(false);
});

test("a link doesn't confirm an address the account changed to", async () => {
  const [token] = tokensTo(ANA);
  await db.update(user).set({ email: "x@y.example" }).where(eq(user.id, anaId));
  expect((await confirm(token)).error).toMatch(DEAD_LINK);
  expect(await isVerified(anaId)).toBe(false);
});

test("a link stops working after an hour, and another can be asked for", async () => {
  await db.update(verification).set({ expiresAt: new Date(Date.now() - 1) });
  expect((await confirm(tokensTo(ANA)[0])).error).toMatch(DEAD_LINK);
  expect((await sendConfirmLinkAction()).message).toContain(ANA);
  expect(await confirm(tokensTo(ANA)[1])).toEqual({});
});

test("nobody can fill an inbox", async () => {
  await sendConfirmLinkAction();
  await sendConfirmLinkAction();
  expect((await sendConfirmLinkAction()).error).toMatch(/Try again in an hour/);
  expect(tokensTo(ANA)).toHaveLength(3);
});

test("the token isn't stored, and the email holds no name", async () => {
  await db.update(user).set({ name: "Win at spam.example" });
  await sendConfirmLinkAction();
  expect(JSON.stringify(mail.sent)).not.toContain("spam.example");
  const stored = JSON.stringify(await db.select().from(verification));
  for (const token of tokensTo(ANA)) expect(stored).not.toContain(token);
});

test("signing up with a taken email says how to get in", async () => {
  const { error } = await authenticate(
    {},
    form({
      mode: "sign-up",
      name: "Ana",
      email: ANA,
      username: "the.real.ana",
      password: NEW_PASSWORD,
      "repeat-password": NEW_PASSWORD,
    }),
  );
  expect(error).toMatch(/already has an account.*Forgot password/);
});

test("the owner takes the account over, and the other person is out", async () => {
  // From before emails had to be confirmed.
  const key = await createApiKey(anaId, "Old", "full");
  await db.insert(oauthClient).values({
    id: "app",
    clientId: "app",
    redirectUris: ["https://app.example/"],
  });
  await connectAssistant(anaId, "app", {
    access: "read",
    redirectUri: "https://app.example/",
  });
  const theirs = new Map(browser.cookies);

  await takeOver();

  browser.cookies = theirs;
  expect(await getUser()).toBeNull();
  expect((await shareWithKey(key)).status).toBe(401);
  expect(await db.$count(assistant)).toBe(0);
  await expect(signIn(ANA)).rejects.toThrow();

  await signIn(ANA, NEW_PASSWORD);
  expect(await isVerified(anaId)).toBe(true);
  expect((await share()).message).toBe("Shared.");
});

test("a new password keeps the keys of a confirmed account", async () => {
  await confirm(tokensTo(ANA)[0]);
  await addKey();
  await takeOver();
  expect(await db.$count(apiKey)).toBe(1);
});

test("an account can move to an email of its own, which confirms it", async () => {
  await emailAction({}, form({ email: "me@example.com", password: PASSWORD }));
  await runAfter();
  const { confirmEmailAction } = await import("@/app/actions");
  const [token] = tokensTo("me@example.com", "profile/email");
  await confirmEmailAction({}, form({ token }));
  expect(await isVerified(anaId)).toBe(true);
  // And Ana can sign up herself.
  await expect(signUp(ANA, "the.real.ana")).resolves.toBeTruthy();
});

test("without emails set up, nothing has to be confirmed", async () => {
  vi.stubEnv("RESEND_API_KEY", "");
  expect((await share()).message).toBe("Shared.");
  expect((await addKey()).values?.key).toBeTruthy();
  mail.sent = [];
  await signUp("eve@example.com", "eve");
  await runAfter();
  expect(mail.sent).toEqual([]);
});
