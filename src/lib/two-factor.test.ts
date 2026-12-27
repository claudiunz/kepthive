import { eq, like, sql } from "drizzle-orm";
import { beforeEach, expect, test, vi } from "vitest";
import { db } from "@/db";
import { session, twoFactor, user, verification } from "@/db/schema";
import { appCode } from "@/test/authenticator";

// Who can sign in to Ana's account once she turned on two-factor sign-in.

// The cookies of the browser that's asking.
const browser = vi.hoisted(() => ({ cookies: new Map<string, string>() }));

const cookieHeader = () =>
  [...browser.cookies]
    .map(([name, value]) => `${name}=${encodeURIComponent(value)}`)
    .join("; ");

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

vi.stubEnv("BETTER_AUTH_URL", "https://kepthive.app");
vi.stubEnv("BETTER_AUTH_SECRET", "a-secret-only-for-this-test-0123456789");

// Better Auth reads the settings above when it loads, so load it after them.
const { auth, getUser } = await import("./auth");
const { createApiKey } = await import("./api-keys");
const { codesLeft } = await import("./two-factor");
const {
  authenticate,
  newBackupCodesAction,
  setUpTwoFactorAction,
  signInCodeAction,
  turnOffTwoFactorAction,
  turnOnTwoFactorAction,
} = await import("@/app/actions");

const ANA = "ana@example.com";
const PASSWORD = "ana-password";

const form = (values: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(values)) data.set(name, value);
  return data;
};

const signIn = (login = ANA, next = "/honey") =>
  authenticate({}, form({ mode: "sign-in", login, password: PASSWORD, next }));

/** The same browser, signing in through the API instead of the page. */
const signInByApi = () =>
  auth.handler(
    new Request("https://kepthive.app/api/auth/sign-in/email", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        cookie: cookieHeader(),
        origin: "https://kepthive.app",
      },
      body: JSON.stringify({ email: ANA, password: PASSWORD }),
    }),
  );

const enterCode = (code: string, kind = "app") =>
  signInCodeAction({}, form({ code, kind, next: "/nectar" }));

const newBrowser = () => browser.cookies.clear();

const ASKED = "Redirected to /sign-in/code?next=%2Fhoney";
const IN = "Redirected to /nectar";
const SAVED = "Redirected to /settings";

/** The app shows another code by now, but tests can't wait for it. */
const aWhileLater = () =>
  db.delete(verification).where(like(verification.identifier, "used-code:%"));

/** Ana sets it up in Settings, without the last step. */
async function setUp() {
  const { setup } = await setUpTwoFactorAction(
    {},
    form({ password: PASSWORD }),
  );
  if (!setup) throw new Error("Not set up");
  return setup;
}

async function turnOn() {
  const setup = await setUp();
  const code = appCode(setup.secret);
  await expect(turnOnTwoFactorAction({}, form({ code }))).rejects.toThrow(
    SAVED,
  );
  await aWhileLater();
  return setup;
}

let anaId: string;

beforeEach(async () => {
  await db.delete(user);
  await db.delete(verification);
  newBrowser();
  const { user: ana } = await auth.api.signUpEmail({
    body: { name: "Ana", email: ANA, password: PASSWORD, username: "ana" },
  });
  anaId = ana.id;
});

test("it's off until a first code shows the app works", async () => {
  await setUp();
  expect(
    (await turnOnTwoFactorAction({}, form({ code: "abc" }))).error,
  ).toMatch(/isn't right/);
  newBrowser();
  await expect(signIn()).rejects.toThrow("Redirected to /honey");
});

test("starting again replaces the key and backup codes", async () => {
  const first = await setUp();
  const second = await setUp();
  expect(await db.$count(twoFactor)).toBe(1);
  const old = form({ code: appCode(first.secret) });
  expect((await turnOnTwoFactorAction({}, old)).error).toMatch(/isn't right/);
  const code = appCode(second.secret);
  await expect(turnOnTwoFactorAction({}, form({ code }))).rejects.toThrow(
    SAVED,
  );

  newBrowser();
  await expect(signIn()).rejects.toThrow(ASKED);
  expect((await enterCode(first.backupCodes[0], "backup")).error).toMatch(
    /isn't right/,
  );
  await expect(enterCode(second.backupCodes[0], "backup")).rejects.toThrow(IN);
});

test("setting it up needs the password", async () => {
  const answer = await setUpTwoFactorAction({}, form({ password: "a-guess" }));
  expect(answer.error).toMatch(/password/i);
  expect(answer.setup).toBeUndefined();
  expect(await db.$count(twoFactor)).toBe(0);
});

test.each([ANA, "ana"])("signing in as %s needs a code", async (login) => {
  const { secret } = await turnOn();
  newBrowser();
  await expect(signIn(login)).rejects.toThrow(ASKED);
  expect(await getUser()).toBeNull();

  expect((await enterCode(appCode(secret, 10))).error).toMatch(/isn't right/);
  expect(await getUser()).toBeNull();

  // Apps show it in two halves.
  const code = appCode(secret);
  await expect(
    enterCode(`${code.slice(0, 3)} ${code.slice(3)}`),
  ).rejects.toThrow(IN);
  expect((await getUser())?.id).toBe(anaId);
});

test("a code without the password gets nowhere", async () => {
  const { secret, backupCodes } = await turnOn();
  newBrowser();
  expect((await enterCode(appCode(secret))).error).toMatch(/Sign in again/);
  expect((await enterCode(backupCodes[0], "backup")).error).toMatch(
    /Sign in again/,
  );
  expect(await getUser()).toBeNull();
});

test("the API gives no token for a password alone", async () => {
  await turnOn();
  const sessions = await db.$count(session);
  const response = await signInByApi();
  expect(await response.json()).toMatchObject({ twoFactorRedirect: true });
  expect(response.headers.get("set-auth-token")).toBeNull();
  expect(await db.$count(session)).toBe(sessions);
});

test("a device can't be trusted to skip the code", async () => {
  const { secret } = await turnOn();
  newBrowser();
  await expect(signIn()).rejects.toThrow(ASKED);
  await auth.api.verifyTOTP({
    body: { code: appCode(secret), trustDevice: true },
    headers: new Headers({ cookie: cookieHeader() }),
  });
  expect(await getUser()).not.toBeNull();
  const again = await signInByApi();
  expect(await again.json()).toMatchObject({ twoFactorRedirect: true });
});

test("a backup code works once", async () => {
  const { backupCodes } = await turnOn();
  expect(await codesLeft(anaId)).toBe(10);
  newBrowser();
  await expect(signIn()).rejects.toThrow(ASKED);
  await expect(enterCode(backupCodes[0], "backup")).rejects.toThrow(IN);
  expect(await codesLeft(anaId)).toBe(9);

  newBrowser();
  await expect(signIn()).rejects.toThrow(ASKED);
  expect((await enterCode(backupCodes[0], "backup")).error).toMatch(
    /already used/,
  );
});

test("new backup codes replace the old ones", async () => {
  const { secret, backupCodes: old } = await turnOn();
  const ask = (password: string, code: string) =>
    newBackupCodesAction({}, form({ password, code }));
  for (const wrong of [
    await ask("a-guess", appCode(secret)),
    await ask(PASSWORD, ""),
    await ask(PASSWORD, appCode(secret, 10)),
  ]) {
    expect(wrong.error).toBeTruthy();
    expect(wrong.backupCodes).toBeUndefined();
  }
  const { backupCodes = [] } = await ask(PASSWORD, appCode(secret));
  expect(backupCodes).toHaveLength(10);

  newBrowser();
  await expect(signIn()).rejects.toThrow(ASKED);
  expect((await enterCode(old[0], "backup")).error).toMatch(/isn't right/);
  await expect(enterCode(backupCodes[0], "backup")).rejects.toThrow(IN);
});

test("guessing codes stops working, even with the password", async () => {
  const { secret } = await turnOn();
  for (let round = 0; round < 2; round++) {
    newBrowser();
    await expect(signIn()).rejects.toThrow(ASKED);
    for (let i = 0; i < 5; i++) await enterCode("abc");
    if (round === 0)
      expect((await enterCode(appCode(secret))).error).toMatch(
        /Too many wrong codes. Sign in again/,
      );
  }
  // Ten in a row: now a new sign-in doesn't help, and neither does the right code.
  newBrowser();
  await expect(signIn()).rejects.toThrow(ASKED);
  expect((await enterCode(appCode(secret))).error).toMatch(/15 minutes/);
  expect(await getUser()).toBeNull();
});

test("turning it on signs out other devices, not this one", async () => {
  const here = new Map(browser.cookies);
  newBrowser();
  await expect(signIn()).rejects.toThrow("Redirected to /honey");
  const other = new Map(browser.cookies);

  browser.cookies = here;
  await turnOn();
  expect(await getUser()).not.toBeNull();
  // Sent twice, e.g. from another tab: nothing changes.
  await expect(
    turnOnTwoFactorAction({}, form({ code: "abc" })),
  ).rejects.toThrow(SAVED);
  expect(await getUser()).not.toBeNull();

  browser.cookies = other;
  expect(await getUser()).toBeNull();
});

const turnOff = (password: string, code: string) =>
  turnOffTwoFactorAction({}, form({ password, code }));

test("turning it off needs the password and a code, and then there's none", async () => {
  const { secret } = await turnOn();
  expect((await turnOff("a-guess", appCode(secret))).error).toMatch(
    /current password/,
  );
  for (const code of ["", "abc", appCode(secret, 10)])
    expect((await turnOff(PASSWORD, code)).error).toMatch(/isn't right/);
  expect(await db.$count(twoFactor)).toBe(1);

  await expect(turnOff(PASSWORD, appCode(secret))).rejects.toThrow(SAVED);
  expect(await db.$count(twoFactor)).toBe(0);

  newBrowser();
  await expect(signIn()).rejects.toThrow("Redirected to /honey");
});

test("without the phone, a backup code turns it off", async () => {
  const { backupCodes } = await turnOn();
  // A wrong password doesn't use it up.
  await turnOff("a-guess", backupCodes[0]);
  expect(await codesLeft(anaId)).toBe(10);
  await expect(turnOff(PASSWORD, backupCodes[0])).rejects.toThrow(SAVED);
  expect(await db.$count(twoFactor)).toBe(0);
});

test.each(["disable", "generate-backup-codes", "get-totp-uri", "enable"])(
  "the API's %s doesn't get around the code",
  async (path) => {
    await turnOn();
    const before = await db.select().from(twoFactor);
    const response = await auth.handler(
      new Request(`https://kepthive.app/api/auth/two-factor/${path}`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie: cookieHeader(),
          origin: "https://kepthive.app",
        },
        body: JSON.stringify({ password: PASSWORD, method: "totp" }),
      }),
    );
    expect(response.ok).toBe(false);
    expect(await db.select().from(twoFactor)).toEqual(before);
  },
);

test("a new password doesn't turn it off", async () => {
  const { secret } = await turnOn();
  // As the link from "Forgot password?" does.
  await db.insert(verification).values({
    id: "1",
    identifier: "reset-password:a-token",
    value: anaId,
    expiresAt: new Date(Date.now() + 60_000),
  });
  await auth.api.resetPassword({
    body: { token: "a-token", newPassword: PASSWORD },
  });
  expect(await getUser()).toBeNull();

  newBrowser();
  await expect(signIn()).rejects.toThrow(ASKED);
  await expect(enterCode(appCode(secret))).rejects.toThrow(IN);
});

test("API keys keep working without a code", async () => {
  const key = await createApiKey(anaId, "Phone", "full");
  await turnOn();
  newBrowser();
  const headers = new Headers({ authorization: `Bearer ${key}` });
  expect((await getUser(headers))?.id).toBe(anaId);
});

test("the secret and backup codes aren't stored as they are", async () => {
  const { secret, backupCodes } = await turnOn();
  const stored = JSON.stringify(await db.select().from(twoFactor));
  expect(stored).not.toContain(secret);
  for (const code of backupCodes) expect(stored).not.toContain(code);
});

test("the command from the README lets someone back in", async () => {
  await turnOn();
  // The same statement as under "Two-factor sign-in" in the README.
  await db.execute(
    sql`with gone as (delete from two_factor where user_id = (select id from "user" where email = ${ANA})) update "user" set two_factor_enabled = false where email = ${ANA}`,
  );
  expect(await db.$count(twoFactor, eq(twoFactor.userId, anaId))).toBe(0);
  newBrowser();
  await expect(signIn()).rejects.toThrow("Redirected to /honey");
  // And they can turn it on again.
  await turnOn();
});

test("a code from the app works once, on the site and in the API", async () => {
  const { secret } = await turnOn();
  const code = appCode(secret);
  newBrowser();
  await expect(signIn()).rejects.toThrow(ASKED);
  await expect(enterCode(code)).rejects.toThrow(IN);

  // Someone who saw it, and knows the password.
  newBrowser();
  await expect(signIn()).rejects.toThrow(ASKED);
  expect((await enterCode(code)).error).toMatch(/already used/);
  const answer = await auth.handler(
    new Request("https://kepthive.app/api/auth/two-factor/verify-totp", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        cookie: cookieHeader(),
        origin: "https://kepthive.app",
      },
      body: JSON.stringify({ code }),
    }),
  );
  expect(answer.status).toBe(400);
  expect(await getUser()).toBeNull();

  // The next one still works.
  await expect(enterCode(appCode(secret, 0.5))).rejects.toThrow(IN);
});

test("two people using the same code at once don't both get in", async () => {
  const { secret } = await turnOn();
  newBrowser();
  await expect(signIn()).rejects.toThrow(ASKED);
  const cookie = cookieHeader();
  const verify = () =>
    auth.api
      .verifyTOTP({
        body: { code: appCode(secret) },
        headers: new Headers({ cookie }),
      })
      .then(
        () => "in",
        () => "refused",
      );
  const results = await Promise.all([verify(), verify(), verify()]);
  expect(results.filter((r) => r === "in")).toHaveLength(1);
});
