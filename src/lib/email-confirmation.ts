import { randomBytes } from "node:crypto";
import type { BetterAuthPlugin } from "better-auth";
import {
  APIError,
  createAuthMiddleware,
  getSessionFromCtx,
} from "better-auth/api";
import { and, eq, gt, like, sql } from "drizzle-orm";
import { after } from "next/server";
import { db } from "@/db";
import {
  apiKey,
  assistant,
  oauthAccessToken,
  oauthConsent,
  oauthRefreshToken,
  user,
  verification,
} from "@/db/schema";
import { hash } from "./api-keys";
import { sendEmail } from "./email";
import { canResetByEmail } from "./password-reset";
import { UserError } from "./utils";

// Anyone can sign up with someone else's email. Until a link sent to it is used,
// an account is private: it can't do what others see, or add a way in that a new
// password doesn't close, so the email's owner can always take it over. Links
// are in `verification`: a hash of the token, and whose email it confirms.

/** How long a link works. */
const LINK_MS = 60 * 60 * 1000;

/** So nobody can fill someone else's inbox. */
const EMAILS_PER_HOUR = 3;

const PREFIX = "confirm-email:";

const MESSAGE =
  "Confirm your email first. You can get a link for that on your Profile page.";

export class EmailNotConfirmed extends UserError {
  constructor() {
    super(MESSAGE);
  }
}

/** Whether an account's email is still to be confirmed. Never without emails. */
export const mustConfirm = (account: { emailVerified: boolean }) =>
  canResetByEmail() && !account.emailVerified;

/** Whether an account can do what others see. */
export async function isConfirmed(userId: string) {
  const [account] = await db
    .select({ emailVerified: user.emailVerified })
    .from(user)
    .where(eq(user.id, userId));
  return account !== undefined && !mustConfirm(account);
}

export async function requireConfirmed(userId: string) {
  if (!(await isConfirmed(userId))) throw new EmailNotConfirmed();
}

/**
 * Two-factor sign-in stays on after a new password, so with someone else's email
 * it would lock them out. Here, as Better Auth's API can turn it on too.
 */
export const confirmBeforeTwoFactor = {
  id: "kepthive-confirm-email",
  hooks: {
    before: [
      {
        matcher: ({ path }) => path === "/two-factor/enable",
        handler: createAuthMiddleware(async (ctx) => {
          const session = await getSessionFromCtx(ctx);
          if (session && mustConfirm(session.user))
            throw new APIError("FORBIDDEN", {
              code: "EMAIL_NOT_CONFIRMED",
              message: MESSAGE,
            });
        }),
      },
    ],
  },
} satisfies BetterAuthPlugin;

/** The account's id, a space and the email, as in email-change.ts. */
const linkValue = (account: { id: string; email: string }) =>
  `${account.id} ${account.email}`;

/** Emails a link that confirms an account's email. */
export async function sendConfirmLink(account: { id: string; email: string }) {
  const token = randomBytes(32).toString("base64url");
  const id = crypto.randomUUID();
  await db.insert(verification).values({
    id,
    identifier: PREFIX + (await hash(token)),
    value: linkValue(account),
    expiresAt: new Date(Date.now() + LINK_MS),
  });
  // Counted with this one in it, so asking many times at once doesn't help.
  const recent = await db.$count(
    verification,
    and(
      like(verification.identifier, `${PREFIX}%`),
      sql`starts_with(${verification.value}, ${`${account.id} `})`,
      gt(verification.expiresAt, new Date()),
    ),
  );
  if (recent > EMAILS_PER_HOUR) {
    await db.delete(verification).where(eq(verification.id, id));
    throw new UserError("You've asked for a few links. Try again in an hour.");
  }

  // From the settings, never from the request, as in password-reset.ts.
  const link = new URL("/profile/confirm", process.env.BETTER_AUTH_URL);
  link.searchParams.set("token", token);
  // No name or username: whoever signed up chose those, and the address.
  await sendEmail({
    to: account.email,
    subject: "Confirm your Kepthive email",
    text: `Someone used this email for a Kepthive account. If it was you, open this link within an hour:

${link}

If it wasn't you, ignore this email. Nothing can be shared from that account until this email is confirmed.`,
  });
}

/** Emails a new account its first link, after the page is sent. */
export async function sendFirstLink(account: { id: string; email: string }) {
  if (!canResetByEmail()) return;
  after(async () => {
    try {
      await sendConfirmLink(account);
    } catch (error) {
      console.error("Emailing a link to confirm an email failed", error);
    }
  });
}

/**
 * Uses a link. Only for whoever is signed in to the account it's for: someone
 * whose email was used by another must not confirm it by opening the link.
 */
export async function confirmOwnEmail(
  account: { id: string; email: string },
  token: string,
) {
  const [link] = await db
    .delete(verification)
    .where(
      and(
        eq(verification.identifier, PREFIX + (await hash(token))),
        eq(verification.value, linkValue(account)),
        gt(verification.expiresAt, new Date()),
      ),
    )
    .returning({ id: verification.id });
  if (!link)
    throw new UserError(
      "This link has expired, was already used, or is for another account.",
    );
  await db
    .update(user)
    .set({ emailVerified: true })
    .where(and(eq(user.id, account.id), eq(user.email, account.email)));
}

/**
 * A new password set with an emailed link confirms the email too. Whoever had
 * the account before may be someone else, so what they connected stops working.
 */
export async function confirmByReset(account: {
  id: string;
  emailVerified: boolean;
}) {
  if (!mustConfirm(account)) return;
  await db.transaction(async (tx) => {
    for (const table of [
      apiKey,
      assistant,
      oauthAccessToken,
      oauthRefreshToken,
      oauthConsent,
    ])
      await tx.delete(table).where(eq(table.userId, account.id));
    await tx
      .update(user)
      .set({ emailVerified: true })
      .where(eq(user.id, account.id));
  });
}
