import { APIError } from "better-auth/api";
import { headers } from "next/headers";
import { z } from "zod";
import { auth } from "./auth";
import { askEmailChange, cancelEmailChange, setEmail } from "./email-change";
import { cancelLinks, canResetByEmail } from "./password-reset";
import { UserError } from "./utils";

// The profile page: your name, username, email and password. What you sign in
// with (email and password) only changes with the current password, so an open
// laptop isn't enough to take over an account.

const MAX_NAME = 80;

const newEmail = z.string().trim().toLowerCase().pipe(z.email().max(254));

/** Whether a new email is confirmed with a link, or changes straight away. */
export const confirmsEmail = canResetByEmail;

/** Runs something that checks the password, and says clearly if it's wrong. */
async function withPassword<T>(task: Promise<T>) {
  try {
    return await task;
  } catch (error) {
    if (error instanceof APIError && error.body?.code === "INVALID_PASSWORD")
      throw new UserError("That isn't your current password.");
    throw error;
  }
}

/** Throws unless it's the password of whoever is signed in. */
export async function checkPassword(password: unknown) {
  await withPassword(
    auth.api.verifyPassword({
      body: { password: String(password) },
      headers: await headers(),
    }),
  );
}

/** Changes the name and username. Better Auth checks the username. */
export async function changeDetails(name: unknown, username: unknown) {
  const newName = String(name ?? "").trim();
  const newUsername = String(username ?? "").trim();
  if (!newName) throw new UserError("Add your name.");
  if (newName.length > MAX_NAME)
    throw new UserError(`Use at most ${MAX_NAME} characters for your name.`);
  if (!newUsername) throw new UserError("Choose a username.");
  await auth.api.updateUser({
    body: {
      name: newName,
      username: newUsername,
      displayUsername: newUsername,
    },
    headers: await headers(),
  });
}

/** Changes the email, or asks to confirm it first. Returns what to tell them. */
export async function changeEmail(
  user: { id: string; email: string },
  email: unknown,
  password: unknown,
) {
  const { data: address } = newEmail.safeParse(email);
  if (!address) throw new UserError("That doesn't look like an email.");
  await checkPassword(password);
  if (address === user.email) throw new UserError("That's already your email.");

  if (!confirmsEmail()) {
    await setEmail(user.id, address, false);
    return "Your email is changed.";
  }
  await askEmailChange(user, address);
  // The same answer when it's taken, so it doesn't tell who has an account.
  return `Open the link we sent to ${address} to finish. Until then, your email stays the same. Not there in a few minutes? Check your spam folder, and that no other account here uses it.`;
}

/** Sets a new password, and signs out every other device. */
export async function changePassword(
  userId: string,
  current: unknown,
  next: unknown,
) {
  await withPassword(
    auth.api.changePassword({
      body: {
        currentPassword: String(current),
        newPassword: String(next),
        revokeOtherSessions: true,
      },
      headers: await headers(),
    }),
  );
  // As with "Forgot password?": links someone else asked for stop working.
  await cancelLinks({ user: { id: userId } });
  await cancelEmailChange(userId);
}
