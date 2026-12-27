import { createHash } from "node:crypto";
import {
  APIError,
  createAuthMiddleware,
  getIP,
  getSessionFromCtx,
} from "better-auth/api";
import { and, eq, gt, inArray } from "drizzle-orm";
import { db } from "@/db";
import { verification } from "@/db/schema";

// Limits how many wrong passwords can be tried, wherever one is asked for, and
// wrong two-factor codes while signed in, which Better Auth doesn't limit. Better
// Auth's own limit only sees its API, not our forms, and counts in memory, which
// Workers don't share. This runs inside Better Auth, so it sees both.
//
// Each try is a row in `verification` until it expires: Better Auth cleans those
// up. A try counts before the password is checked, so many at once don't slip
// through, and is taken back unless the password was wrong.

const MINUTE = 60 * 1000;

// By network, someone trying a few passwords on many accounts is stopped. By
// account, someone with many networks is. The second is higher, as anyone can
// use it up for an account they know the name of. "Forgot password?" clears it.
const LIMITS = {
  network: { max: 20, window: 15 * MINUTE },
  account: { max: 100, window: 60 * MINUTE },
} as const;

/** Where a password or code is checked while signed in. */
const SIGNED_IN = new Set([
  "/verify-password",
  "/change-password",
  "/two-factor/enable",
  "/two-factor/disable",
  "/two-factor/get-totp-uri",
  "/two-factor/generate-backup-codes",
  "/two-factor/verify-totp",
  "/two-factor/verify-backup-code",
]);

const WRONG = new Set([
  "INVALID_PASSWORD",
  "INVALID_EMAIL_OR_PASSWORD",
  "INVALID_USERNAME_OR_PASSWORD",
  "INVALID_CODE",
  "INVALID_BACKUP_CODE",
]);

/** Hashed, as people sometimes type their password where the email goes. */
const identifierOf = (kind: keyof typeof LIMITS, who: string) =>
  `wrong-password:${kind}:${createHash("sha256").update(who.trim().toLowerCase()).digest("hex")}`;

type Context = Parameters<Parameters<typeof createAuthMiddleware>[0]>[0];

/** Whose password is being tried: what was typed to sign in, or who's signed in. */
async function accountIn(ctx: Context): Promise<string | null> {
  if (ctx.path === "/sign-in/email" || ctx.path === "/sign-in/username") {
    const typed = ctx.body?.email ?? ctx.body?.username;
    return typeof typed === "string" ? typed : null;
  }
  if (!SIGNED_IN.has(ctx.path)) return null;
  return (await getSessionFromCtx(ctx))?.user.id ?? null;
}

// The tries of a request, to take back once the password turns out right.
const tries = new WeakMap<object, string[]>();

/** Counts a try, or refuses it when there were too many wrong ones. */
export const countGuess = createAuthMiddleware(async (ctx) => {
  const account = await accountIn(ctx);
  if (!account) return;
  const network = ctx.headers && getIP(ctx.headers, ctx.context.options);

  const now = Date.now();
  const rows = [
    { kind: "account" as const, who: account },
    ...(network ? [{ kind: "network" as const, who: network }] : []),
  ].map(({ kind, who }) => ({
    id: crypto.randomUUID(),
    identifier: identifierOf(kind, who),
    value: "",
    expiresAt: new Date(now + LIMITS[kind].window),
    max: LIMITS[kind].max,
  }));
  const ids = rows.map((r) => r.id);
  await db.insert(verification).values(rows.map(({ max: _, ...row }) => row));

  const counts = await Promise.all(
    rows.map((r) =>
      db.$count(
        verification,
        and(
          eq(verification.identifier, r.identifier),
          gt(verification.expiresAt, new Date(now)),
        ),
      ),
    ),
  );
  if (rows.some((r, i) => counts[i] > r.max)) {
    // Not counted, so trying on doesn't make the wait longer.
    await takeBack(ids);
    throw new APIError("TOO_MANY_REQUESTS", {
      code: "TOO_MANY_WRONG_PASSWORDS",
      message:
        "Too many wrong passwords or codes. Try again in an hour, or use “Forgot password?” to set a new one.",
    });
  }
  tries.set(ctx.context, ids);
});

/** Only wrong passwords and codes stay counted. */
export const forgetRightGuess = createAuthMiddleware(async (ctx) => {
  const ids = tries.get(ctx.context);
  if (!ids) return;
  const { returned } = ctx.context;
  const code = returned instanceof APIError ? returned.body?.code : undefined;
  if (!code || !WRONG.has(code)) await takeBack(ids);
});

const takeBack = (ids: string[]) =>
  db.delete(verification).where(inArray(verification.id, ids));

/** Once a new password is set by email, its owner can sign in straight away. */
export async function forgetGuesses(user: {
  id: string;
  email: string;
  username?: string | null;
}) {
  const names = [user.id, user.email, user.username].filter((n) => n != null);
  await db.delete(verification).where(
    inArray(
      verification.identifier,
      names.map((name) => identifierOf("account", name)),
    ),
  );
}
