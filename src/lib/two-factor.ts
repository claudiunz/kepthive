import { APIError } from "better-auth/api";
import { and, eq, inArray } from "drizzle-orm";
import { headers } from "next/headers";
import { encode } from "uqr";
import { db } from "@/db";
import { session } from "@/db/schema";
import { auth } from "./auth";
import { checkPassword } from "./profile";
import { UserError } from "./utils";

// Two-factor sign-in: a code from an authenticator app after the password.
// Better Auth makes and checks the codes, and stores them encrypted; this adds
// what the pages need around it.

/** What someone needs to add Kepthive to their authenticator app. */
export type Setup = {
  // Opens the app on a phone. The QR code holds the same.
  uri: string;
  // For typing it in by hand.
  secret: string;
  qr: { size: number; path: string };
  backupCodes: string[];
};

/** Better Auth's errors, in words that say what to do. */
const MESSAGES: Record<string, string> = {
  CODE_ALREADY_USED:
    "That code was already used. Wait for the next one in your app.",
  INVALID_CODE:
    "That code isn't right. Use the newest one, and check that your phone's clock is right.",
  INVALID_BACKUP_CODE: "That backup code isn't right, or was already used.",
  INVALID_TWO_FACTOR_COOKIE: "That took too long. Sign in again.",
  TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE: "Too many wrong codes. Sign in again.",
  ACCOUNT_TEMPORARILY_LOCKED: "Too many wrong codes. Try again in 15 minutes.",
  TOTP_ALREADY_ENABLED: "Two-factor sign-in is already on.",
};

async function clearly<T>(task: Promise<T>) {
  try {
    return await task;
  } catch (error) {
    const code = error instanceof APIError ? error.body?.code : undefined;
    if (code && MESSAGES[code]) throw new UserError(MESSAGES[code]);
    throw error;
  }
}

/** A code as typed: apps show "123 456", so spaces don't count. */
const typed = (code: unknown) => String(code ?? "").replace(/\s/g, "");

/** A QR code as an SVG path. Drawn here, so the secret goes to no other site. */
function drawQr(text: string) {
  // With the 4 blank modules around it that the standard asks for.
  const { size, data } = encode(text, { border: 4 });
  const path = data
    .flatMap((row, y) =>
      row.map((dark, x) => (dark ? `M${x} ${y}h1v1h-1z` : "")),
    )
    .join("");
  return { size, path };
}

/** The name in the app: this site's, as you may use more than one Kepthive. */
function issuer() {
  const site = process.env.BETTER_AUTH_URL;
  return site ? new URL(site).hostname : "Kepthive";
}

/** Makes the secret and backup codes. Nothing changes until turnOn. */
export async function setUp(password: unknown): Promise<Setup> {
  const made = await clearly(
    auth.api.enableTwoFactor({
      body: { password: String(password), issuer: issuer(), method: "totp" },
      headers: await headers(),
    }),
  );
  if (made.method !== "totp") throw new Error("Expected an authenticator app");
  return {
    uri: made.totpURI,
    secret: new URL(made.totpURI).searchParams.get("secret") ?? "",
    qr: drawQr(made.totpURI),
    backupCodes: made.backupCodes,
  };
}

/** Turns it on once a code shows the app is set up, and signs out other devices. */
export async function turnOn(
  { id: userId, twoFactorEnabled }: { id: string; twoFactorEnabled?: unknown },
  code: unknown,
) {
  if (twoFactorEnabled) return;
  // These signed in with a password alone.
  const before = await db
    .select({ id: session.id })
    .from(session)
    .where(eq(session.userId, userId));
  await clearly(
    auth.api.verifyTOTP({
      body: { code: typed(code) },
      headers: await headers(),
    }),
  );
  // This device has a new session by now.
  await db.delete(session).where(
    and(
      eq(session.userId, userId),
      inArray(
        session.id,
        before.map((s) => s.id),
      ),
    ),
  );
}

export async function turnOff(password: unknown, code: unknown) {
  // The password first, so a wrong one doesn't use up a backup code.
  await checkPassword(password);
  await checkCode(code);
  await clearly(
    auth.api.disableTwoFactor({
      body: { password: String(password) },
      headers: await headers(),
    }),
  );
}

/** Replaces the backup codes: the old ones stop working. */
export async function newBackupCodes(password: unknown, code: unknown) {
  await checkPassword(password);
  await checkCode(code);
  const { backupCodes } = await clearly(
    auth.api.generateBackupCodes({
      body: { password: String(password) },
      headers: await headers(),
    }),
  );
  return backupCodes;
}

/** How many backup codes are left, for an account that has it on. */
export async function codesLeft(userId: string) {
  const { backupCodes } = await auth.api.viewBackupCodes({ body: { userId } });
  return backupCodes.length;
}

/**
 * Throws unless it's a code from the app of whoever is signed in, or one of
 * their backup codes, which have a dash. Wrong ones are limited in guessing.ts.
 */
export async function checkCode(code: unknown) {
  await verify(code, typed(code).includes("-"));
}

/** Finishes signing in after the password, with a code from the app or a backup code. */
export async function signInWithCode(code: unknown, backup: boolean) {
  await verify(code, backup);
}

async function verify(code: unknown, backup: boolean) {
  const request = { body: { code: typed(code) }, headers: await headers() };
  await clearly(
    backup ? auth.api.verifyBackupCode(request) : auth.api.verifyTOTP(request),
  );
}
