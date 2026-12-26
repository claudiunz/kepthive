import { and, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { apiKey, KEY_ACCESS, type KeyAccess } from "@/db/schema";
import { UserError } from "./utils";

// Keys look like kh_ followed by 43 random characters. They are random enough
// that a plain SHA-256 hash is safe to store; the key itself never is.
const PREFIX = "kh_";
const MAX_KEYS = 20;

/** The hash that's stored of a key, or of a token from the sign-in (oauth.ts). */
export async function hash(secret: string) {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(secret),
  );
  return Buffer.from(digest).toString("hex");
}

/** What a request was sent with as `Authorization: Bearer …`, if anything. */
export const bearerIn = (headers?: Headers) =>
  headers?.get("authorization")?.match(/^Bearer\s+(\S+)$/i)?.[1] ?? null;

/** The API key a request was sent with (`Authorization: Bearer kh_…`), if any. */
export function apiKeyIn(headers?: Headers) {
  const token = bearerIn(headers);
  return token?.startsWith(PREFIX) ? token : null;
}

/** Creates a key and returns it. It is shown once and can't be read again. */
export async function createApiKey(
  userId: string,
  name: unknown,
  access: unknown,
) {
  const label = typeof name === "string" ? name.trim().slice(0, 80) : "";
  if (!label) throw new UserError("Name the key, e.g. iPhone shortcut.");
  const allowed = KEY_ACCESS.find((a) => a === access);
  if (!allowed) throw new UserError("Choose what the key can do.");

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
    access: allowed,
  });
  return key;
}

export function listApiKeys(userId: string) {
  return db
    .select({
      id: apiKey.id,
      name: apiKey.name,
      start: apiKey.start,
      access: apiKey.access,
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

/** Lets a key that can read your library also read your notes, or stops it. */
export async function setReadsNotes(
  userId: string,
  id: string,
  readsNotes: boolean,
) {
  await db
    .update(apiKey)
    .set({ access: readsNotes ? "read_notes" : "read" })
    .where(
      and(
        eq(apiKey.id, id),
        eq(apiKey.userId, userId),
        inArray(apiKey.access, ["read", "read_notes"]),
      ),
    );
}

/** Who a key belongs to and what it can do, or null if there is no such key. */
export async function findApiKey(
  key: string,
): Promise<{ userId: string; access: KeyAccess } | null> {
  const [found] = await db
    .update(apiKey)
    .set({ lastUsedAt: new Date() })
    .where(eq(apiKey.hash, await hash(key)))
    .returning({ userId: apiKey.userId, access: apiKey.access });
  return found ?? null;
}
