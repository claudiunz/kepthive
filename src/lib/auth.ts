import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { bearer } from "better-auth/plugins";
import { headers } from "next/headers";
import { db } from "@/db";

export const auth = betterAuth({
  database: drizzleAdapter(db, { provider: "pg" }),
  emailAndPassword: { enabled: true },
  // bearer: lets the mobile app and share shortcuts call the API with a token.
  // nextCookies must stay last so Server Actions can set cookies.
  plugins: [bearer(), nextCookies()],
});

/** The signed-in user for the current request, or null. */
export async function getUser(requestHeaders?: Headers) {
  const session = await auth.api.getSession({
    headers: requestHeaders ?? (await headers()),
  });
  return session?.user ?? null;
}
