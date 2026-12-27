import { APIError } from "better-auth/api";

// The name and username everyone sees next to what someone shares. Checked as an
// account is stored, so Better Auth's own API follows the same rules as our forms.

export const MAX_NAME = 80;

// People would take these for whoever runs the site.
const RESERVED = new Set([
  "admin",
  "administrator",
  "help",
  "kepthive",
  "moderator",
  "official",
  "root",
  "security",
  "staff",
  "support",
  "system",
]);

const refuse = (message: string) => new APIError("BAD_REQUEST", { message });

/** A name on one line, without characters that turn the text around it. */
export function cleanName(name: string) {
  const clean = name
    .replace(/\p{Bidi_Control}/gu, "")
    .replace(/[\p{Cc}\p{Z}]+/gu, " ")
    .trim();
  if (!clean) throw refuse("Add your name.");
  if (clean.length > MAX_NAME)
    throw refuse(`Use at most ${MAX_NAME} characters for your name.`);
  return clean;
}

export function checkUsername(username: string) {
  if (RESERVED.has(username.toLowerCase().replace(/[^a-z]/g, "")))
    throw refuse("That username is taken. Choose another one.");
}

type Account = { name?: string; username?: string | null };

/** Checks what's new in an account. before: how it was, if it was there. */
export function checkAccount<T extends Account>(
  account: T,
  before?: Record<string, unknown> | null,
) {
  const { name, username } = account;
  // An admin may have one of those, and whoever has one already keeps it.
  if (username && username !== before?.username && before?.role !== "admin")
    checkUsername(username);
  return {
    data: name === undefined ? account : { ...account, name: cleanName(name) },
  };
}
