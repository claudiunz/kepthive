import { and, eq, inArray, isNull, lt, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { draft, note, project, save, syncTarget } from "@/db/schema";
import type { ContributionInput } from "./contributions";
import { hubUrl } from "./hub";
import { importEntries, listEntries, MAX_RECORDS } from "./transfer";
import { UserError } from "./utils";

// Copies your library between your own instance and your account on the hub
// (kepthive.app, or HUB_URL), with an API key from your settings there. Your
// instance does the asking both ways, as the hub can't reach it.

export { hubUrl, isHub } from "./hub";

// Enough for a whole library in one answer.
const TIMEOUT_MS = 60_000;

/** Calls the hub's API and explains what went wrong. */
async function call(
  origin: string,
  key: string,
  path = "/api/saves/import",
  init: RequestInit = {},
) {
  let response: Response;
  try {
    response = await fetch(`${origin}${path}`, {
      ...init,
      redirect: "manual",
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: {
        authorization: `Bearer ${key}`,
        "content-type": "application/json",
      },
    });
  } catch {
    throw new UserError("Couldn't reach the hub.");
  }
  if (response.status >= 300 && response.status < 400)
    throw new UserError(
      "The hub asked for a login. If it's behind Cloudflare Access, let /api/sync, /api/saves and /api/contributions through.",
    );
  if (response.status === 401)
    throw new UserError(
      "The hub refused the key. Create one with full access in its settings.",
    );
  if (response.status === 404)
    throw new UserError(
      `${new URL(origin).host} hasn't been updated for this yet. Try again later.`,
    );
  // Refused, or over a limit there: the hub says why.
  if (response.status === 400 || response.status === 429) {
    const { error } = await response.json().catch(() => ({}));
    throw new UserError(error ?? "The hub refused that.");
  }
  if (!response.ok) throw new UserError(`The hub answered ${response.status}.`);
  return response.status === 204 ? null : response.json();
}

/** Your connection to the hub. One made for another hub address doesn't count. */
export async function getSyncTarget(userId: string) {
  const hub = hubUrl();
  if (!hub) return null;
  const [found] = await db
    .select()
    .from(syncTarget)
    .where(and(eq(syncTarget.userId, userId), eq(syncTarget.url, hub)));
  return found ?? null;
}

/** Checks the key with the hub, then remembers it. */
export async function connect(userId: string, form: FormData) {
  const hub = hubUrl();
  if (!hub) throw new UserError("This is the hub; there's nothing to sync to.");
  const key = String(form.get("key") ?? "").trim();
  if (!key) throw new UserError("Paste an API key from your hub settings.");

  const me = (await call(hub, key)) as { username?: string };
  const values = {
    url: hub,
    key,
    username: me.username ?? null,
    receivedAt: null,
  };
  await db
    .insert(syncTarget)
    .values({ userId, ...values })
    .onConflictDoUpdate({ target: syncTarget.userId, set: values });
  // A new place: nothing has been sent there yet.
  for (const table of [project, save, note]) {
    await db
      .update(table)
      .set({ syncedAt: null, updatedAt: sql`${table.updatedAt}` })
      .where(eq(table.userId, userId));
  }
  await db
    .update(draft)
    .set({ syncedAt: null })
    .where(eq(draft.userId, userId));
}

export async function disconnect(userId: string) {
  await db.delete(syncTarget).where(eq(syncTarget.userId, userId));
}

/** What was changed here and not sent yet: ids of projects, saves, notes and drafts. */
export async function unsent(userId: string) {
  const changed = await Promise.all([
    ...[project, save, note].map((table) =>
      db
        .select({ id: table.id })
        .from(table)
        .where(
          and(
            eq(table.userId, userId),
            or(isNull(table.syncedAt), lt(table.syncedAt, table.updatedAt)),
          ),
        ),
    ),
    // Drafts can't be edited.
    db
      .select({ id: draft.id })
      .from(draft)
      .where(and(eq(draft.userId, userId), isNull(draft.syncedAt))),
  ]);
  return changed.flat().map((row) => row.id);
}

/** Remembers what arrived. It didn't change, so its own date stays. */
async function markSent(userId: string, ids: string[], syncedAt: Date) {
  for (const table of [project, save, note]) {
    await db
      .update(table)
      .set({ syncedAt, updatedAt: sql`${table.updatedAt}` })
      .where(and(eq(table.userId, userId), inArray(table.id, ids)));
  }
  await db
    .update(draft)
    .set({ syncedAt })
    .where(and(eq(draft.userId, userId), inArray(draft.id, ids)));
}

/**
 * Sends entries (all that changed when no ids are given) and marks the ones
 * that arrived. Returns how many were sent, how many failed and why.
 */
export async function push(userId: string, only?: string[]) {
  const target = await getSyncTarget(userId);
  if (!target) throw new UserError("Connect to the hub in settings first.");

  // From before reading, so a change made meanwhile is sent next time.
  const startedAt = new Date();
  const ids = new Set(only ?? (await unsent(userId)));
  const entries = (await listEntries(userId)).filter((e) => ids.has(e.id));
  let sent = 0;
  let failed = 0;
  let error: string | undefined;

  for (let i = 0; i < entries.length; i += MAX_RECORDS) {
    const batch = entries.slice(i, i + MAX_RECORDS);
    const { results } = (await call(target.url, target.key, "/api/sync", {
      method: "POST",
      body: JSON.stringify({ entries: batch.map((e) => e.entry) }),
    })) as { results: { ok: boolean; error?: string }[] };

    const done = batch.filter((_, j) => results[j]?.ok).map((e) => e.id);
    sent += done.length;
    failed += batch.length - done.length;
    error ??= results.find((r) => !r.ok)?.error;
    if (done.length) await markSent(userId, done, startedAt);
  }
  return { sent, failed, error };
}

/**
 * Copies what's in your account on the hub to here: everything the first time,
 * then what changed there since. The newer version of each thing wins, and
 * nothing is deleted.
 */
export async function pull(userId: string) {
  const target = await getSyncTarget(userId);
  if (!target) throw new UserError("Connect to the hub in settings first.");

  const since = target.receivedAt
    ? `?since=${target.receivedAt.toISOString()}`
    : "";
  const { asOf, entries } = (await call(
    target.url,
    target.key,
    `/api/sync${since}`,
  )) as { asOf: string; entries: unknown[] };
  const results = await importEntries(userId, entries, new Date());
  const refused = results.filter((r) => !r.ok);
  // Fetch it all again next time if something didn't fit now.
  if (!refused.length) {
    await db
      .update(syncTarget)
      .set({ receivedAt: new Date(asOf) })
      .where(eq(syncTarget.userId, userId));
  }
  return {
    received: results.filter((r) => r.ok && r.changed).length,
    failed: refused.length,
    error: refused[0]?.error,
  };
}

/** The hub connection, required on a self-hosted instance to share publicly. */
async function requireHub(userId: string) {
  const target = await getSyncTarget(userId);
  if (!target) {
    const host = new URL(hubUrl() ?? "https://kepthive.app").host;
    throw new UserError(
      `Public sharing happens on ${host}. Connect to it in Settings first.`,
    );
  }
  return target;
}

/** Shares a contribution on the hub and returns its id there. */
export async function publishToHub(
  userId: string,
  link: string,
  input: ContributionInput,
) {
  const target = await requireHub(userId);
  const { id } = (await call(target.url, target.key, "/api/contributions", {
    method: "POST",
    // Only the link: the hub describes public items itself.
    body: JSON.stringify({ item: { url: link }, ...input }),
  })) as { id: string };
  return id;
}

/** Deletes a contribution from the hub. */
export async function unpublishFromHub(userId: string, hubId: string) {
  const target = await requireHub(userId);
  await call(
    target.url,
    target.key,
    `/api/contributions/${encodeURIComponent(hubId)}`,
    { method: "DELETE" },
  );
}
