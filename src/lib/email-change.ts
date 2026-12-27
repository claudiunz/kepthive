import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt, like, sql } from "drizzle-orm";
import { after } from "next/server";
import { db } from "@/db";
import { user, verification } from "@/db/schema";
import { sendEmail } from "./email";
import { cancelLinks } from "./password-reset";
import { UserError } from "./utils";

// Changing the email of an account. The new one only counts once a link sent to
// it is used, so a typo or someone else's address can't take over the account.
// Links are in `verification`: a hash of the token, and whose email becomes what.

/** How long a link works. */
const LINK_MS = 60 * 60 * 1000;

/** So nobody can fill someone else's inbox. */
const CHANGES_PER_HOUR = 3;

const PREFIX = "change-email:";
// Cancelled links stay until they expire, as they count for the limit above.
const CANCELLED = `${PREFIX}cancelled`;

/** The token itself is only in the email, so reading the database isn't enough. */
const identifierOf = (token: string) =>
  PREFIX + createHash("sha256").update(token).digest("hex");

const recentOf = (userId: string) =>
  and(
    like(verification.identifier, `${PREFIX}%`),
    // The value is the account's id, a space and the new email.
    sql`starts_with(${verification.value}, ${`${userId} `})`,
    gt(verification.expiresAt, new Date()),
  );

const working = (token: string) =>
  and(
    eq(verification.identifier, identifierOf(token)),
    gt(verification.expiresAt, new Date()),
  );

/** An account's links to change its email stop working. */
export async function cancelEmailChange(userId: string) {
  await db
    .update(verification)
    .set({ identifier: CANCELLED })
    .where(recentOf(userId));
}

async function isTaken(email: string) {
  return (await db.$count(user, eq(user.email, email))) > 0;
}

async function emailBoth(from: string, to: string, token: string) {
  // From the settings, never from the request, as in password-reset.ts.
  const site = process.env.BETTER_AUTH_URL;
  const link = new URL("/profile/email", site);
  link.searchParams.set("token", token);

  // No name or username in either: anyone can choose those, and the address.
  const emails = [
    {
      to: from,
      subject: "Your Kepthive email is about to change",
      text: `Someone asked to use another email for your Kepthive account, and knew its password. If it was you, there's nothing to do here: open the link we sent to the new address.

If it wasn't you, set a new password now, which also stops the change:

${new URL("/sign-in/forgot", site)}`,
    },
  ];
  // The person asking isn't told, or they could find out who has an account.
  if (!(await isTaken(to)))
    emails.push({
      to,
      subject: "Confirm your new Kepthive email",
      text: `Someone asked to use this email for their Kepthive account. If it was you, open this link within an hour:

${link}

If it wasn't you, ignore this email. Nothing changes.`,
    });

  // One failing doesn't stop the other.
  for (const result of await Promise.allSettled(emails.map(sendEmail))) {
    if (result.status === "rejected")
      console.error("Emailing about a new address failed", result.reason);
  }
}

/** Emails a link to the new address, and a warning to the old one. */
export async function askEmailChange(
  account: { id: string; email: string },
  email: string,
) {
  const asked = () => db.$count(verification, recentOf(account.id));
  const tooMany = () =>
    new UserError("You've asked for a few links. Try again in an hour.");
  if ((await asked()) >= CHANGES_PER_HOUR) throw tooMany();

  // Only the newest link works, so one sent to a mistyped address doesn't.
  await cancelEmailChange(account.id);
  const token = randomBytes(32).toString("base64url");
  const id = crypto.randomUUID();
  await db.insert(verification).values({
    id,
    identifier: identifierOf(token),
    value: `${account.id} ${email}`,
    expiresAt: new Date(Date.now() + LINK_MS),
  });
  // Again with this one in it, as many may have asked at once.
  if ((await asked()) > CHANGES_PER_HOUR) {
    await db.delete(verification).where(eq(verification.id, id));
    throw tooMany();
  }
  // After the page is sent, so the time it takes tells nothing either.
  after(() => emailBoth(account.email, email, token));
}

/** Changes the email. verified: a link sent to it was used. */
export async function setEmail(
  userId: string,
  email: string,
  verified: boolean,
) {
  if (await isTaken(email))
    throw new UserError("That email already has an account here.");
  await db
    .update(user)
    .set({ email, emailVerified: verified })
    .where(eq(user.id, userId));
  // Links to set a new password went to the old address.
  await cancelLinks({ user: { id: userId } });
}

/** The new email a link is for, or null when the link doesn't work any more. */
export async function emailFor(token: string) {
  const [link] = await db.select().from(verification).where(working(token));
  return link ? link.value.slice(link.value.indexOf(" ") + 1) : null;
}

/** Uses a link: its address becomes the account's email. */
export async function confirmEmail(token: string) {
  const [link] = await db
    .delete(verification)
    .where(working(token))
    .returning({ value: verification.value });
  if (!link)
    throw new UserError(
      "This link has expired, was already used, or was replaced by a newer one.",
    );
  const space = link.value.indexOf(" ");
  await setEmail(link.value.slice(0, space), link.value.slice(space + 1), true);
}
