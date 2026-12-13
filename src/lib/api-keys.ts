import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { apiKey } from "@/db/schema";
import { UserError } from "./utils";

// Keys look like kh_ followed by 43 random characters. They are random enough
// that a plain SHA-256 hash is safe to store; the key itself never is.
const PREFIX = "kh_";
const MAX_KEYS = 20;

async function hash(key: string) {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(key),
  );
  return Buffer.from(digest).toString("hex");
}

export const isApiKey = (token: string) => token.startsWith(PREFIX);

/** Creates a key and returns it. It is shown once and can't be read again. */
export async function createApiKey(userId: string, name: unknown) {
  const label = typeof name === "string" ? name.trim().slice(0, 80) : "";
  if (!label) throw new UserError("Name the key, e.g. iPhone shortcut.");

  const keys = await db
    .select({ id: apiKey.id })
    .from(apiKey)
    .where(eq(apiKey.userId, userId));
  if (keys.length >= MAX_KEYS)
    throw new UserError(`You can have up to ${MAX_KEYS} keys.`);

  const key =
    PREFIX +
    Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString(
      "base64url",
    );
  await db.insert(apiKey).values({
    userId,
    name: label,
    start: key.slice(0, PREFIX.length + 4),
    hash: await hash(key),
  });
  return key;
}

export function listApiKeys(userId: string) {
  return db
    .select({
      id: apiKey.id,
      name: apiKey.name,
      start: apiKey.start,
      lastUsedAt: apiKey.lastUsedAt,
      createdAt: apiKey.createdAt,
    })
    .from(apiKey)
    .where(eq(apiKey.userId, userId))
    .orderBy(desc(apiKey.createdAt));
}

export async function revokeApiKey(userId: string, id: string) {
  await db
    .delete(apiKey)
    .where(and(eq(apiKey.id, id), eq(apiKey.userId, userId)));
}

/** The id of the user a key belongs to, or null if there is no such key. */
export async function userIdForApiKey(key: string) {
  const [found] = await db
    .update(apiKey)
    .set({ lastUsedAt: new Date() })
    .where(eq(apiKey.hash, await hash(key)))
    .returning({ userId: apiKey.userId });
  return found?.userId ?? null;
}
