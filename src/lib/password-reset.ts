import { and, eq, gt, like } from "drizzle-orm";
import { after } from "next/server";
import { db } from "@/db";
import { verification } from "@/db/schema";
import { canEmail, sendEmail } from "./email";

// "Forgot password?" on the sign-in page. Better Auth makes and checks the
// links (see auth.ts); this emails them.

/** How long a link works, in seconds. */
export const LINK_SECONDS = 60 * 60;

/** So nobody can fill someone else's inbox. */
const EMAILS_PER_HOUR = 3;

/** Whether people can ask for a link: emails and the site's address are set up. */
export const canResetByEmail = () =>
  canEmail() && Boolean(process.env.BETTER_AUTH_URL);

/** An account's links that still work. */
const linksOf = (userId: string) =>
  and(
    eq(verification.value, userId),
    like(verification.identifier, "reset-password:%"),
    gt(verification.expiresAt, new Date()),
  );

async function emailLink(user: { id: string; email: string }, token: string) {
  // Links last an hour, so those that still work are the ones from the last
  // hour, this one included.
  if ((await db.$count(verification, linksOf(user.id))) > EMAILS_PER_HOUR) {
    return;
  }

  // From the settings, never from the request: a forged Host header could
  // otherwise send the token to another site.
  const link = new URL("/sign-in/reset", process.env.BETTER_AUTH_URL);
  link.searchParams.set("token", token);

  // No name or username: anyone can sign up with someone else's email, and
  // could use them to put their own words in our email.
  await sendEmail({
    to: user.email,
    subject: "Set a new Kepthive password",
    text: `Someone asked to set a new password for your Kepthive account. If it was you, open this link within an hour:

${link}

If it wasn't you, ignore this email. Your password stays the same.`,
  });
}

/**
 * Emails a link after the page is sent, so the time it takes doesn't tell
 * anyone whether an email has an account here.
 */
export async function sendResetLink({
  user,
  token,
}: {
  user: { id: string; email: string };
  token: string;
}) {
  after(async () => {
    try {
      await emailLink(user, token);
    } catch (error) {
      console.error("Emailing a password link failed", error);
    }
  });
}

/** Once a password is set, the account's other links stop working. */
export async function cancelLinks({ user }: { user: { id: string } }) {
  await db.delete(verification).where(linksOf(user.id));
}
