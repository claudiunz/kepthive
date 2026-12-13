import { and, eq, inArray, isNull, lt, or } from "drizzle-orm";
import { db } from "@/db";
import { save, syncTarget } from "@/db/schema";
import type { ContributionInput } from "./contributions";
import { listSaves } from "./saves";
import { MAX_RECORDS, toRecord } from "./transfer";
import { UserError } from "./utils";

// Sends your saves from your own instance to your account on the hub
// (kepthive.app, or HUB_URL), with an API key from your settings there.

const TIMEOUT_MS = 20_000;

const origin = (url: string | undefined) => {
  try {
    return url ? new URL(url).origin : null;
  } catch {
    return null;
  }
};

/** Whether this instance is the hub: where public sharing happens. */
export const isHub = () => hubUrl() === null;

/** The hub's address, or null on the hub itself, where there's nothing to sync to. */
export function hubUrl() {
  const hub = origin(process.env.HUB_URL || "https://kepthive.app");
  return hub && hub !== origin(process.env.BETTER_AUTH_URL) ? hub : null;
}

/** Calls the other instance's import API and explains what went wrong. */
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
      "The hub asked for a login. If it's behind Cloudflare Access, let /api/saves and /api/contributions through.",
    );
  if (response.status === 401)
    throw new UserError(
      "The hub refused the key. Create a new one in its settings.",
    );
  if (response.status === 404)
    throw new UserError("The hub doesn't have the sync API yet.");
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
  const values = { url: hub, key, username: me.username ?? null };
  await db
    .insert(syncTarget)
    .values({ userId, ...values })
    .onConflictDoUpdate({ target: syncTarget.userId, set: values });
  // A new place: nothing has been sent there yet.
  await db.update(save).set({ syncedAt: null }).where(eq(save.userId, userId));
}

export async function disconnect(userId: string) {
  await db.delete(syncTarget).where(eq(syncTarget.userId, userId));
}

/** Saves changed since they were last sent, or never sent. */
export function unsynced(userId: string) {
  return db
    .select({ id: save.id })
    .from(save)
    .where(
      and(
        eq(save.userId, userId),
        or(isNull(save.syncedAt), lt(save.syncedAt, save.updatedAt)),
      ),
    );
}

/**
 * Sends saves (all changed ones when no ids are given) and marks the ones that
 * arrived. Returns how many were sent and how many failed.
 */
export async function push(userId: string, saveIds?: string[]) {
  const target = await getSyncTarget(userId);
  if (!target) throw new UserError("Connect to the hub in settings first.");

  const ids = new Set(saveIds ?? (await unsynced(userId)).map((s) => s.id));
  const rows = (await listSaves(userId)).filter((r) => ids.has(r.save.id));
  let sent = 0;
  let failed = 0;

  for (let i = 0; i < rows.length; i += MAX_RECORDS) {
    const batch = rows.slice(i, i + MAX_RECORDS);
    const { results } = (await call(target.url, target.key, undefined, {
      method: "POST",
      body: JSON.stringify({ saves: batch.map(toRecord) }),
    })) as { results: { ok: boolean }[] };

    const done = batch.filter((_, j) => results[j]?.ok).map((r) => r.save.id);
    sent += done.length;
    failed += batch.length - done.length;
    if (done.length) {
      // updatedAt too, so the save counts as unchanged since it was sent.
      const now = new Date();
      await db
        .update(save)
        .set({ syncedAt: now, updatedAt: now })
        .where(and(eq(save.userId, userId), inArray(save.id, done)));
    }
  }
  return { sent, failed };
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
