import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { follow, user, verification } from "@/db/schema";
import { checkPassword } from "./profile";
import { checkCode } from "./two-factor";

// Deleting an account, for good. Better Auth can do it too, but its API skips
// the password for whoever signed in within a day, and never asks for a
// two-factor code, so that stays off.

/**
 * Deletes an account and everything only it has. The database deletes what
 * refers to it, and keeps records of AI use and payments without a name (see
 * schema.ts). Items stay, as they're shared by everyone who saved the link.
 */
export async function deleteAccount(
  { id: userId, twoFactorEnabled }: { id: string; twoFactorEnabled?: unknown },
  password: unknown,
  code: unknown,
) {
  await checkPassword(password);
  if (twoFactorEnabled) await checkCode(code);
  await db.transaction(async (tx) => {
    // These hold the account's id as text, so the database doesn't see them.
    await tx
      .delete(follow)
      .where(and(eq(follow.targetType, "user"), eq(follow.targetId, userId)));
    // Links to change the email or password start with the id, and may hold
    // the new address.
    await tx
      .delete(verification)
      .where(sql`starts_with(${verification.value}, ${userId})`);
    await tx.delete(user).where(eq(user.id, userId));
  });
}
