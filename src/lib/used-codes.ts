import type { BetterAuthPlugin } from "better-auth";
import {
  APIError,
  createAuthMiddleware,
  getSessionFromCtx,
} from "better-auth/api";
import { eq, lt } from "drizzle-orm";
import { db } from "@/db";
import { verification } from "@/db/schema";
import { hash } from "./api-keys";

// A code from an authenticator app works for about a minute, so whoever sees one
// being typed could use it too. Better Auth allows that; here each works once.
// Used ones are in `verification`, hashed, until they'd stop working anyway.

const PATH = "/two-factor/verify-totp";

/** A code works a step early and a step late, and a step is 30 seconds. */
const WORKS_MS = 2 * 60 * 1000;

/** Better Auth's cookie between the password and the code. */
const COOKIE = "two_factor";

type Context = Parameters<Parameters<typeof createAuthMiddleware>[0]>[0];

/** Whose code it is: who's signed in, or who just typed their password. */
async function accountIn(ctx: Context) {
  const session = await getSessionFromCtx(ctx);
  if (session) return session.user.id;
  const { createAuthCookie, internalAdapter, secret } = ctx.context;
  const signingIn = await ctx.getSignedCookie(
    createAuthCookie(COOKIE).name,
    secret,
  );
  if (!signingIn) return null;
  return (await internalAdapter.findVerificationValue(signingIn))?.value;
}

// The code of a request, to take back when it turns out wrong.
const claims = new WeakMap<object, string>();

export const eachCodeOnce = {
  id: "kepthive-used-codes",
  hooks: {
    before: [
      {
        matcher: ({ path }) => path === PATH,
        handler: createAuthMiddleware(async (ctx) => {
          const account = await accountIn(ctx);
          // Better Auth answers that there's nobody to check it for.
          if (!account) return;
          const id = `used-code:${await hash(`${account} ${ctx.body?.code}`)}`;
          const now = Date.now();
          const expiresAt = new Date(now + WORKS_MS);
          // Claimed before it's checked, so two at once can't both use it.
          const claimed = await db
            .insert(verification)
            .values({ id, identifier: id, value: account, expiresAt })
            .onConflictDoUpdate({
              target: verification.id,
              set: { expiresAt },
              setWhere: lt(verification.expiresAt, new Date(now)),
            })
            .returning({ id: verification.id });
          if (!claimed.length)
            throw new APIError("BAD_REQUEST", {
              code: "CODE_ALREADY_USED",
              message:
                "That code was already used. Wait for the next one in your app.",
            });
          claims.set(ctx.context, id);
        }),
      },
    ],
    after: [
      {
        matcher: ({ path }) => path === PATH,
        handler: createAuthMiddleware(async (ctx) => {
          const id = claims.get(ctx.context);
          if (id && ctx.context.returned instanceof APIError)
            await db.delete(verification).where(eq(verification.id, id));
        }),
      },
    ],
  },
} satisfies BetterAuthPlugin;
