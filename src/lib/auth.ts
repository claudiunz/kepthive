import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { bearer, username } from "better-auth/plugins";
import { headers } from "next/headers";
import { db } from "@/db";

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
  // bearer: lets the mobile app and share shortcuts call the API with a token.
  // nextCookies must stay last so Server Actions can set cookies.
  plugins: [username(), bearer(), nextCookies()],
});

/** The signed-in user for the current request, or null. */
export async function getUser(requestHeaders?: Headers) {
  const session = await auth.api.getSession({
    headers: requestHeaders ?? (await headers()),
  });
  return session?.user ?? null;
}

export function isModerator(user: { role?: string | null } | null) {
  return user?.role === "moderator" || user?.role === "admin";
}
