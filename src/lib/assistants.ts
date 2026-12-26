import {
  and,
  desc,
  eq,
  gt,
  inArray,
  isNull,
  lt,
  notExists,
  sql,
} from "drizzle-orm";
import { db } from "@/db";
import {
  type AssistantAccess,
  assistant,
  oauthAccessToken,
  oauthClient,
  oauthClientAssertion,
  oauthConsent,
  oauthRefreshToken,
} from "@/db/schema";
import { hash } from "./api-keys";

// Assistants people connected by signing in: ChatGPT, Claude and others. Better
// Auth gives them tokens (see oauth.ts), but a token only says whose assistant
// it is. What it can do is in `assistant`, which only its person changes.

/** Tokens start with this. An API key starts with kh_, so they never mix. */
export const TOKEN_PREFIX = "kho_";

const DAY = 24 * 60 * 60 * 1000;

const isAssistant = (userId: string, clientId: string) =>
  and(eq(assistant.userId, userId), eq(assistant.clientId, clientId));

/** Whose assistant a token belongs to and what it can do, or null. */
export async function findAssistant(
  token: string,
): Promise<{ userId: string; access: AssistantAccess } | null> {
  if (!token.startsWith(TOKEN_PREFIX)) return null;
  const now = new Date();
  const [found] = await db
    .update(assistant)
    .set({ lastUsedAt: now })
    .from(oauthAccessToken)
    .where(
      and(
        eq(
          oauthAccessToken.token,
          await hash(token.slice(TOKEN_PREFIX.length)),
        ),
        eq(assistant.userId, oauthAccessToken.userId),
        eq(assistant.clientId, oauthAccessToken.clientId),
        gt(oauthAccessToken.expiresAt, now),
        isNull(oauthAccessToken.revoked),
      ),
    )
    .returning({ userId: assistant.userId, access: assistant.access });
  return found ?? null;
}

/** Connects an assistant, or changes what one that's connected can do. */
export async function connectAssistant(
  userId: string,
  clientId: string,
  approved: { access: AssistantAccess; redirectUri: string },
) {
  await db
    .insert(assistant)
    .values({ userId, clientId, ...approved })
    .onConflictDoUpdate({
      target: [assistant.userId, assistant.clientId],
      set: approved,
    });
}

export const isConnected = async (userId: string, clientId: string) =>
  (await db.$count(assistant, isAssistant(userId, clientId))) > 0;

export function listAssistants(userId: string) {
  return db
    .select({
      clientId: assistant.clientId,
      name: oauthClient.name,
      redirectUri: assistant.redirectUri,
      access: assistant.access,
      lastUsedAt: assistant.lastUsedAt,
      createdAt: assistant.createdAt,
    })
    .from(assistant)
    .innerJoin(oauthClient, eq(oauthClient.clientId, assistant.clientId))
    .where(eq(assistant.userId, userId))
    .orderBy(desc(assistant.createdAt));
}

/** Disconnects an assistant at once: every token it holds stops working. */
export async function disconnectAssistant(userId: string, clientId: string) {
  await db.transaction(async (tx) => {
    await tx.delete(assistant).where(isAssistant(userId, clientId));
    for (const table of [oauthAccessToken, oauthRefreshToken, oauthConsent])
      await tx
        .delete(table)
        .where(and(eq(table.userId, userId), eq(table.clientId, clientId)));
  });
}

/** Lets an assistant that reads your library also read your notes, or stops it. */
export async function setAssistantReadsNotes(
  userId: string,
  clientId: string,
  readsNotes: boolean,
) {
  await db
    .update(assistant)
    .set({ access: readsNotes ? "read_notes" : "read" })
    .where(
      and(
        isAssistant(userId, clientId),
        inArray(assistant.access, ["read", "read_notes"]),
      ),
    );
}

/**
 * Deletes what's no longer of use: expired tokens, and apps that nobody has
 * connected in a week. Any app can introduce itself, so those would pile up.
 */
export async function tidyAssistants() {
  const now = new Date();
  await db.delete(oauthAccessToken).where(lt(oauthAccessToken.expiresAt, now));
  await db
    .delete(oauthRefreshToken)
    .where(lt(oauthRefreshToken.expiresAt, now));
  await db
    .delete(oauthClientAssertion)
    .where(lt(oauthClientAssertion.expiresAt, now));
  await db
    .delete(oauthClient)
    .where(
      and(
        lt(oauthClient.updatedAt, new Date(now.getTime() - 7 * DAY)),
        notExists(
          db
            .select({ one: sql`1` })
            .from(assistant)
            .where(eq(assistant.clientId, oauthClient.clientId)),
        ),
      ),
    );
}
