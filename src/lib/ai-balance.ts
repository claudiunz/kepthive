import {
  and,
  count,
  desc,
  eq,
  gt,
  gte,
  isNotNull,
  lte,
  or,
  sql,
} from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { db } from "@/db";
import { aiMonth, aiUsage, user } from "@/db/schema";
import { UserError } from "./utils";

// Who the AI runs for, and what it costs them. With AI_PLAN_BUDGET, an account
// needs a paid month: some AI, that each call takes its real cost from. At zero
// only the AI stops. Without it, as on your own Kepthive, the AI is for everyone.
// What each call used is always recorded.
//
// Costs are counted in micros, millionths of a dollar. People see them as pollen.

/** What people call it. To rename it, change this and the docs. */
export const UNIT = "pollen";

/** One pollen is $0.0001 of what the AI really costs. */
const MICROS_PER_UNIT = 100;

/** "39,995 pollen". Rounded down, as less than one can't be used. */
export const inUnits = (micros: number) =>
  `${Math.floor(micros / MICROS_PER_UNIT).toLocaleString("en")} ${UNIT}`;

/** The AI won't run for this account now: it's off, or nothing pays for it. */
export class AiRefused extends UserError {
  status = 403;
}

/** An amount in dollars from the environment, or null when it isn't set. */
function dollarSetting(name: string) {
  const text = process.env[name]?.trim();
  if (!text) return null;
  const value = Number(text);
  // A typo must not make the AI free.
  if (!(value >= 0)) throw new Error(`${name} must be a number, 0 or more`);
  return value;
}

/** What the AI costs, in dollars per million tokens, if the site says so. */
function prices() {
  const input = dollarSetting("AI_PRICE_INPUT");
  const output = dollarSetting("AI_PRICE_OUTPUT");
  return input === null || output === null ? null : { input, output };
}

// Enough for any plan, and it catches a typo.
const MOST_BUDGET = 1000;

/** The AI in each paid month, in micros, or null when it's for everyone. */
export function planBudget() {
  const dollars = dollarSetting("AI_PLAN_BUDGET");
  if (dollars === null) return null;
  if (dollars < 0.01 || dollars > MOST_BUDGET)
    throw new Error(`AI_PLAN_BUDGET must be from 0.01 to ${MOST_BUDGET}`);
  if (!prices())
    throw new Error("AI_PLAN_BUDGET needs AI_PRICE_INPUT and AI_PRICE_OUTPUT");
  return Math.round(dollars * 1_000_000);
}

/** "$0.05", or "$0.0002" when cents don't show it. */
export const money = (dollars: number, digits = 4) =>
  dollars.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: digits,
  });

/** The first moment of this month, or of one some months away. */
function monthStart(away = 0) {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + away, 1));
}

// About the most a call uses: a screenshot and a long answer, asked for twice.
const MOST: Tokens = { input: 14_000, output: 8_192 };

// A call that isn't over by then was cut off, so it no longer counts.
const LONGEST_CALL = 10 * 60 * 1000;

// The database, or a transaction in it.
type Reader = Pick<typeof db, "select">;

/** Paid months under way. */
const underWay = (now = new Date()) =>
  and(lte(aiMonth.startsAt, now), gt(aiMonth.endsAt, now));

/** An account's paid month. A new one replaces the last: nothing carries over. */
async function monthOf(reader: Reader, userId: string) {
  const [month] = await reader
    .select({
      micros: aiMonth.micros,
      startsAt: aiMonth.startsAt,
      endsAt: aiMonth.endsAt,
    })
    .from(aiMonth)
    .where(and(eq(aiMonth.userId, userId), underWay()))
    .orderBy(desc(aiMonth.startsAt), desc(aiMonth.id))
    .limit(1);
  return month;
}

/** Calls that count: those that are over, and those still under way. */
const counted = () =>
  or(
    isNotNull(aiUsage.outputTokens),
    gte(aiUsage.createdAt, new Date(Date.now() - LONGEST_CALL)),
  );

/** What an account can use the AI for now. */
export async function aiStanding(userId: string, reader: Reader = db) {
  const [account] = await reader
    .select({ off: user.aiOff, role: user.role })
    .from(user)
    .where(eq(user.id, userId));
  if (!account) throw new Error("No such account");
  // In micros. Null is as much as they like.
  if (planBudget() === null || account.role === "admin")
    return { off: account.off, left: null, endsAt: null };
  const month = await monthOf(reader, userId);
  if (!month) return { off: account.off, left: 0, endsAt: null };
  const [{ charged }] = await reader
    .select({
      charged: sql<number>`coalesce(sum(${aiUsage.charged}), 0)::float`,
    })
    .from(aiUsage)
    .where(
      and(
        eq(aiUsage.userId, userId),
        gte(aiUsage.createdAt, month.startsAt),
        counted(),
      ),
    );
  return {
    off: account.off,
    // The last call can cost a little more than what was left. Nobody owes that.
    left: Math.max(0, month.micros - charged),
    endsAt: month.endsAt,
  };
}

export type AiStanding = Awaited<ReturnType<typeof aiStanding>>;

/** A free account, which doesn't include AI. */
export const isFree = ({ left, endsAt }: AiStanding) =>
  left !== null && endsAt === null;

/** Whether an account used all the AI in its paid month. */
export const isUsedUp = ({ left, endsAt }: AiStanding) =>
  left !== null && endsAt !== null && left < MICROS_PER_UNIT;

/** Why the AI won't run for an account, or null. */
export function refusal(standing: AiStanding) {
  if (isFree(standing))
    return "Free accounts don't include AI. You can connect your own AI assistant in Settings.";
  if (standing.off)
    return "AI is off for your account. You can turn it on in Settings.";
  return isUsedUp(standing)
    ? `Your ${UNIT} is used up, so AI is paused until your next paid month.`
    : null;
}

/** Throws, and says why, if the AI won't run for this account now. */
export async function requireAi(userId: string) {
  const why = refusal(await aiStanding(userId));
  if (why) throw new AiRefused(why);
}

/** Who pays for an AI call. Null, for nobody, only runs without a plan. */
export type Payer = string | null;

export type Tokens = { input: number; output: number };

/** What tokens cost, in micros, or null without prices. */
function cost({ input, output }: Tokens) {
  const price = prices();
  // Dollars per million tokens are millionths of a dollar per token.
  return price && Math.ceil(input * price.input + output * price.output);
}

/**
 * Records an AI call before it's made, or throws AiRefused. What it costs is only
 * known afterwards, so until then it counts as the most it could be. Returns how
 * to finish, with the tokens it used.
 */
export async function startCall(
  userId: Payer,
  { task, model }: { task: string; model: string },
) {
  const { id, pays } = await db.transaction(async (tx) => {
    let pays = false;
    if (userId) {
      // One at a time for each account, so many at once can't all see the same
      // amount left.
      await tx
        .select({ id: user.id })
        .from(user)
        .where(eq(user.id, userId))
        .for("no key update");
      const standing = await aiStanding(userId, tx);
      const why = refusal(standing);
      if (why) throw new AiRefused(why);
      pays = standing.left !== null;
    } else if (planBudget() !== null) {
      throw new AiRefused("There's no account to pay for the AI.");
    }
    const micros = cost(MOST);
    const [call] = await tx
      .insert(aiUsage)
      .values({
        userId,
        task,
        model,
        micros,
        charged: pays ? (micros ?? 0) : 0,
        createdAt: new Date(),
      })
      .returning({ id: aiUsage.id });
    return { id: call.id, pays };
  });

  return async (tokens: Tokens) => {
    const micros = cost(tokens);
    await db
      .update(aiUsage)
      .set({
        inputTokens: tokens.input,
        outputTokens: tokens.output,
        micros,
        charged: pays ? (micros ?? 0) : 0,
      })
      .where(eq(aiUsage.id, id));
  };
}

/** The same day a month later, or the last one of a shorter month. */
export function monthLater(date: Date) {
  const later = new Date(date);
  later.setUTCMonth(later.getUTCMonth() + 1);
  // 31 January would become 3 March: go back to the end of February.
  if (later.getUTCDate() !== date.getUTCDate()) later.setUTCDate(0);
  return later;
}

/**
 * Gives an account a paid month of AI, in place of any it has now.
 * The reference says what paid for it, such as an invoice's id, and only counts
 * once: giving it again does nothing and returns false, so it's safe to repeat.
 */
export async function giveMonth(
  userId: string,
  reference: string,
  startsAt = new Date(),
) {
  const micros = planBudget();
  if (micros === null) throw new UserError("Set AI_PLAN_BUDGET first.");
  if (!reference) throw new Error("A paid month needs a reference");
  const given = await db
    .insert(aiMonth)
    .values({
      userId,
      reference,
      micros,
      startsAt,
      endsAt: monthLater(startsAt),
    })
    .onConflictDoNothing({ target: aiMonth.reference })
    .returning({ id: aiMonth.id });
  return given.length > 0;
}

/** The account with this username or email address. */
export async function findAccount(name: string) {
  const text = name.trim().toLowerCase();
  const [account] = await db
    .select({ id: user.id, name: user.name })
    .from(user)
    // A username can't have an @, so it's never someone else's address.
    .where(eq(text.includes("@") ? user.email : user.username, text));
  if (!account) throw new UserError("There's no account with that name.");
  return account;
}

/** What everyone's paid months still have, in micros. */
export async function leftForEveryone() {
  const month = db
    .selectDistinctOn([aiMonth.userId])
    .from(aiMonth)
    // Without an account, nobody can use it any more.
    .where(and(isNotNull(aiMonth.userId), underWay()))
    .orderBy(aiMonth.userId, desc(aiMonth.startsAt), desc(aiMonth.id))
    .as("month");
  const left = await db
    .select({
      micros: sql<number>`greatest(0, ${month.micros} - coalesce(sum(${aiUsage.charged}), 0))::float`,
    })
    .from(month)
    .leftJoin(
      aiUsage,
      and(
        eq(aiUsage.userId, month.userId),
        gte(aiUsage.createdAt, month.startsAt),
        counted(),
      ),
    )
    .groupBy(month.id, month.micros);
  return left.reduce((sum, { micros }) => sum + micros, 0);
}

/** Turns the AI on or off for your own account. */
export async function setAiOff(userId: string, off: boolean) {
  await db.update(user).set({ aiOff: off }).where(eq(user.id, userId));
}

/** What the AI was used for and cost, this month and the two before it. */
export async function aiCosts() {
  const month = sql<string>`to_char(${aiUsage.createdAt}, 'YYYY-MM')`;
  const sum = (column: AnyPgColumn) =>
    sql<number>`coalesce(sum(${column}), 0)::float`;
  return db
    .select({
      month,
      task: aiUsage.task,
      model: aiUsage.model,
      calls: count(),
      inputTokens: sum(aiUsage.inputTokens),
      outputTokens: sum(aiUsage.outputTokens),
      // In micros.
      charged: sum(aiUsage.charged),
      // In dollars.
      cost: sql<number>`coalesce(sum(${aiUsage.micros}), 0)::float / 1000000`,
    })
    .from(aiUsage)
    .where(
      and(
        gte(aiUsage.createdAt, monthStart(-2)),
        isNotNull(aiUsage.outputTokens),
      ),
    )
    .groupBy(month, aiUsage.task, aiUsage.model)
    .orderBy(desc(month), aiUsage.task, aiUsage.model);
}
