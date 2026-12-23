import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { bearer, captcha, username } from "better-auth/plugins";
import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { db } from "@/db";
import { user } from "@/db/schema";
import { apiKeyIn, findApiKey } from "./api-keys";
import { captchaSiteKey } from "./captcha";

export type Role = "user" | "moderator" | "admin";

export const auth = betterAuth({
  database: drizzleAdapter(db, { provider: "pg" }),
  emailAndPassword: { enabled: true },
  user: {
    additionalFields: {
      // Set by admins only, never from sign-up input.
      role: { type: "string", defaultValue: "user", input: false },
      // How the AI should write your private summaries. Set in settings.
      instructions: { type: "string", required: false, input: false },
    },
  },
  // username: public hive URLs, e.g. /hive/ana
  // bearer: lets the mobile app call the API with a session token. Share
  // shortcuts and scripts use API keys from settings instead (see getUser).
  // captcha: Turnstile on the sign-up API, when its keys are set. The sign-up
  // form checks it itself (see authenticate), as server calls skip this.
  // nextCookies must stay last so Server Actions can set cookies.
  plugins: [
    username(),
    bearer(),
    ...(captchaSiteKey()
      ? [
          captcha({
            provider: "cloudflare-turnstile",
            secretKey: process.env.TURNSTILE_SECRET_KEY ?? "",
            endpoints: ["/sign-up/email"],
          }),
        ]
      : []),
    nextCookies(),
  ],
});

/**
 * The signed-in user for the current request, or null. API routes pass their
 * request headers, and there an API key also works: `Authorization: Bearer kh_…`.
 * A key that can only save is refused, unless the route sets onlySaves: it does
 * nothing but add to the library.
 */
export async function getUser(
  requestHeaders?: Headers,
  { onlySaves = false } = {},
) {
  const token = apiKeyIn(requestHeaders);
  if (token) {
    const key = await findApiKey(token);
    if (!key || (key.access !== "full" && !onlySaves)) return null;
    const [found] = await db.select().from(user).where(eq(user.id, key.userId));
    return found ?? null;
  }

  const session = await auth.api.getSession({
    headers: requestHeaders ?? (await headers()),
  });
  return session?.user ?? null;
}

export function isModerator(user: { role?: string | null } | null) {
  return user?.role === "moderator" || user?.role === "admin";
}
