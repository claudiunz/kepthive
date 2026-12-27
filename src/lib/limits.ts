import { and, eq, gt, lt, sql } from "drizzle-orm";
import { db } from "@/db";
import { user } from "@/db/auth-schema";
import { usage } from "@/db/schema";
import { isHub } from "./hub";
import { UserError } from "./utils";

// Per-account limits on what costs the instance: AI calls, page reads and
// public posts. On by default on the hub, off on a self-hosted instance (set
// LIMITS=on to use them). Each limit can be changed with its LIMIT_* variable.

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

const ACTIONS = {
  // Picks, reviews, tips and guides shared.
  share: { env: "LIMIT_SHARES_PER_HOUR", max: 30, window: HOUR },
  // Links reported.
  report: { env: "LIMIT_REPORTS_PER_DAY", max: 20, window: DAY },
  // New links this instance reads and describes with AI.
  describe: { env: "LIMIT_NEW_LINKS_PER_DAY", max: 100, window: DAY },
  // Private summaries written on request.
  summary: { env: "LIMIT_SUMMARIES_PER_DAY", max: 50, window: DAY },
  // Notes written, here or by an assistant.
  note: { env: "LIMIT_NOTES_PER_DAY", max: 200, window: DAY },
  // Cells suggested, which a moderator reads.
  suggest: { env: "LIMIT_SUGGESTIONS_PER_DAY", max: 10, window: DAY },
  // Saves synced from another instance.
  sync: { env: "LIMIT_SYNCED_PER_DAY", max: 1000, window: DAY },
} as const;

export type Action = keyof typeof ACTIONS;

const MESSAGES: Record<Action, string> = {
  share: "You've shared a lot in the last hour. Try again later.",
  report: "You've reported a lot of links today. Try again tomorrow.",
  describe: "You've added a lot of new links today. Try again tomorrow.",
  summary: "You've asked for a lot of summaries today. Try again tomorrow.",
  note: "You've written a lot of notes today. Try again tomorrow.",
  suggest: "You've suggested a lot of cells today. Try again tomorrow.",
  sync: "You've synced a lot of saves today. The rest will sync tomorrow.",
};

/** Over a limit: APIs answer 429 Too Many Requests. */
export class LimitError extends UserError {
  status = 429;
}

const enabled = () =>
  process.env.LIMITS ? process.env.LIMITS === "on" : isHub();

const number = (name: string, fallback: number) => {
  const value = Number(process.env[name]);
  return Number.isFinite(value) && value >= 0 ? value : fallback;
};

// The database, or a transaction in it.
type Reader = Pick<typeof db, "select">;

/** An account's limit: lower on its first day, so throwaway accounts are less useful. */
async function limitFor(reader: Reader, userId: string, action: Action) {
  const { env, max } = ACTIONS[action];
  const limit = number(env, max);
  const [account] = await reader
    .select({ createdAt: user.createdAt })
    .from(user)
    .where(eq(user.id, userId));
  const isNew = !account || Date.now() - account.createdAt.getTime() < DAY;
  if (!isNew) return limit;
  const percent = number("LIMIT_NEW_ACCOUNT_PERCENT", 20);
  return Math.max(1, Math.floor((limit * percent) / 100));
}

/** How much more an account may do now: Infinity when limits are off. */
export async function allowance(
  userId: string,
  action: Action,
  reader: Reader = db,
) {
  if (!enabled()) return Number.POSITIVE_INFINITY;
  const limit = await limitFor(reader, userId, action);
  const since = new Date(Date.now() - ACTIONS[action].window);
  const [{ used }] = await reader
    .select({ used: sql<number>`coalesce(sum(${usage.amount}), 0)::int` })
    .from(usage)
    .where(
      and(
        eq(usage.userId, userId),
        eq(usage.action, action),
        gt(usage.createdAt, since),
      ),
    );
  return Math.max(0, limit - used);
}

/**
 * Records that an account does something, or throws a LimitError if that
 * would take it over its limit. amount: e.g. how many saves are synced.
 */
export async function use(userId: string, action: Action, amount = 1) {
  if (!enabled()) return;
  await db.transaction(async (tx) => {
    // One at a time for each account, so many at once can't all see the same
    // room left.
    await tx
      .select({ id: user.id })
      .from(user)
      .where(eq(user.id, userId))
      .for("no key update");
    if ((await allowance(userId, action, tx)) < amount)
      throw new LimitError(MESSAGES[action]);
    await tx.insert(usage).values({ userId, action, amount });
  });
  // Now and then, forget what's older than any limit.
  if (Math.random() < 0.01) {
    await db
      .delete(usage)
      .where(lt(usage.createdAt, new Date(Date.now() - 2 * DAY)));
  }
}
