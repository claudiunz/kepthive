import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { bearer, captcha, twoFactor, username } from "better-auth/plugins";
import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { db } from "@/db";
import { user } from "@/db/schema";
import { apiKeyIn, findApiKey } from "./api-keys";
import { findAssistant } from "./assistants";
import { captchaSiteKey } from "./captcha";
import { cancelEmailChange } from "./email-change";
import {
  confirmBeforeTwoFactor,
  confirmByReset,
  sendFirstLink,
} from "./email-confirmation";
import { countGuess, forgetGuesses, forgetRightGuess } from "./guessing";
import { checkAccount } from "./names";
import { connectPlugins } from "./oauth";
import { cancelLinks, LINK_SECONDS, sendResetLink } from "./password-reset";
import { eachCodeOnce } from "./used-codes";

export type Role = "user" | "moderator" | "admin";

export const auth = betterAuth({
  database: drizzleAdapter(db, { provider: "pg" }),
  emailAndPassword: {
    enabled: true,
    sendResetPassword: sendResetLink,
    resetPasswordTokenExpiresIn: LINK_SECONDS,
    onPasswordReset: async ({ user }) => {
      await cancelLinks({ user });
      await cancelEmailChange(user.id);
      await forgetGuesses(user);
      await confirmByReset(user);
    },
    // Whoever knew the old password is signed out too.
    revokeSessionsOnPasswordReset: true,
  },
  // Our own link, as Better Auth's also works for whoever isn't signed in.
  databaseHooks: {
    user: {
      create: {
        before: async (account) => checkAccount(account),
        after: sendFirstLink,
      },
      update: {
        before: async (changes, ctx) =>
          checkAccount(changes, ctx?.context.session?.user),
      },
    },
  },
  // Wrong passwords are limited on every form and API that asks for one.
  hooks: { before: countGuess, after: forgetRightGuess },
  // With the password alone, these turn two-factor sign-in off, or show what
  // codes are made from. Our own forms ask for a code first (see two-factor.ts).
  disabledPaths: [
    "/two-factor/disable",
    "/two-factor/generate-backup-codes",
    "/two-factor/get-totp-uri",
  ],
  // Cloudflare sets this header itself, so nobody can pretend to be elsewhere.
  // Other hosts pass on whatever is sent in it, so there it isn't used.
  ...(navigator.userAgent === "Cloudflare-Workers" && {
    advanced: { ipAddress: { ipAddressHeaders: ["cf-connecting-ip"] } },
  }),
  // Where an app's request to connect ends up when it's wrong (see oauth.ts).
  onAPIError: { errorURL: "/connect/error" },
  user: {
    additionalFields: {
      // Set by admins only, never from sign-up input.
      role: { type: "string", defaultValue: "user", input: false },
      // How the AI should write your private summaries. Set in settings.
      instructions: { type: "string", required: false, input: false },
    },
  },
  // username: public page URLs, e.g. /hive/ana
  // twoFactor: codes from an authenticator app, for accounts that turn it on in
  // settings (see two-factor.ts). Before bearer, so a password alone never gets
  // a token.
  // confirmBeforeTwoFactor: it needs a confirmed email first.
  // eachCodeOnce: a code from the app can't be used again.
  // bearer: lets the mobile app call the API with a session token. Share
  // shortcuts and scripts use API keys from settings instead (see getUser).
  // captcha: Turnstile on the APIs to sign up and to ask for a password link,
  // when its keys are set. Their forms check it themselves (see formCaptcha), as
  // server calls skip this.
  // connectPlugins: signing in from ChatGPT and other assistants.
  // nextCookies must stay last so Server Actions can set cookies.
  plugins: [
    username(),
    // 0: never skip the code on a "trusted" device. Staying signed in is enough.
    twoFactor({ trustDeviceMaxAge: 0 }),
    confirmBeforeTwoFactor,
    eachCodeOnce,
    bearer(),
    ...(captchaSiteKey()
      ? [
          captcha({
            provider: "cloudflare-turnstile",
            secretKey: process.env.TURNSTILE_SECRET_KEY ?? "",
            endpoints: ["/sign-up/email", "/request-password-reset"],
          }),
        ]
      : []),
    ...connectPlugins(),
    nextCookies(),
  ],
});

/**
 * The account an API key, or an assistant that signed in, belongs to and what
 * it can do, or null.
 */
export async function accountFor(token: string) {
  const holder = (await findApiKey(token)) ?? (await findAssistant(token));
  if (!holder) return null;
  const [found] = await db
    .select()
    .from(user)
    .where(eq(user.id, holder.userId));
  return found ? { user: found, access: holder.access } : null;
}

/**
 * The signed-in user for the current request, or null. API routes pass their
 * request headers, and there an API key also works: `Authorization: Bearer kh_…`.
 * Only a key with full access: the others, and the tokens of assistants that
 * signed in, are for the MCP server.
 */
export async function getUser(requestHeaders?: Headers) {
  const token = apiKeyIn(requestHeaders);
  if (token) {
    const account = await accountFor(token);
    return account?.access === "full" ? account.user : null;
  }

  const session = await auth.api.getSession({
    headers: requestHeaders ?? (await headers()),
  });
  return session?.user ?? null;
}

export function isModerator(user: { role?: string | null } | null) {
  return user?.role === "moderator" || user?.role === "admin";
}

export function isAdmin(user: { role?: string | null } | null) {
  return user?.role === "admin";
}
