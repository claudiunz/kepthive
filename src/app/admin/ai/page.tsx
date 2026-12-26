import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { aiEnabled } from "@/lib/ai";
import {
  aiCosts,
  inUnits,
  leftForEveryone,
  money,
  planBudget,
} from "@/lib/ai-balance";
import { getUser, isAdmin } from "@/lib/auth";
import { GiveMonthForm } from "./give-month-form";

export const metadata: Metadata = { title: "AI costs" };

type Row = Awaited<ReturnType<typeof aiCosts>>[number];

const TASKS: Record<string, string> = {
  extract: "Describing links",
  summarise: "Summaries",
  suggest: "Suggesting instructions",
};

const number = (n: number) => n.toLocaleString("en");

const total = (rows: Row[]) => rows.reduce((sum, row) => sum + row.cost, 0);

/** What this month cost, also when it's nothing yet, and what people have left. */
function ThisMonth({ cost, left }: { cost: number; left: number | null }) {
  return (
    <section className="card space-y-1">
      <h2 className="text-xl font-medium">
        {money(cost)} spent on AI this month
      </h2>
      <p className="muted">
        {left === null
          ? "Everyone can use the AI, without a limit."
          : `People have ${inUnits(left)} left to use, which would cost ${money(left / 1_000_000)}.`}
      </p>
    </section>
  );
}

function Month({
  month,
  rows,
  plan,
}: {
  month: string;
  rows: Row[];
  // Whether people pay, so there's something to show for it.
  plan: boolean;
}) {
  const name = new Date(`${month}-01`).toLocaleDateString("en", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
  return (
    <section className="card">
      <h2 className="font-medium">
        {name}: {money(total(rows))}
      </h2>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="label">
            <tr>
              <th className="py-2 pr-4 font-normal">Used for</th>
              <th className="py-2 pr-4 text-right font-normal">Calls</th>
              <th className="py-2 pr-4 text-right font-normal">Tokens in</th>
              <th className="py-2 pr-4 text-right font-normal">Tokens out</th>
              {plan && (
                <th className="py-2 pr-4 text-right font-normal">
                  People used
                </th>
              )}
              <th className="py-2 pr-4 text-right font-normal">Cost</th>
              <th className="py-2 text-right font-normal">Per call</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-rule">
            {rows.map((row) => (
              <tr key={`${row.task} ${row.model}`}>
                <td className="py-2 pr-4">
                  {TASKS[row.task] ?? row.task}
                  <span className="muted block text-xs">{row.model}</span>
                </td>
                <td className="py-2 pr-4 text-right">{number(row.calls)}</td>
                <td className="py-2 pr-4 text-right">
                  {number(row.inputTokens)}
                </td>
                <td className="py-2 pr-4 text-right">
                  {number(row.outputTokens)}
                </td>
                {plan && (
                  <td className="py-2 pr-4 text-right">
                    {inUnits(row.charged)}
                  </td>
                )}
                <td className="py-2 pr-4 text-right">{money(row.cost)}</td>
                <td className="py-2 text-right">
                  {money(row.cost / row.calls, 6)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

async function Costs() {
  if (!isAdmin(await getUser())) notFound();
  const rows = await aiCosts();
  const budget = planBudget();
  const months = [...new Set(rows.map((row) => row.month))];
  const thisMonth = new Date().toISOString().slice(0, 7);

  return (
    <div className="space-y-6">
      <ThisMonth
        cost={total(rows.filter((row) => row.month === thisMonth))}
        left={budget === null ? null : await leftForEveryone()}
      />
      {/* A new reference each time, so a form sent twice counts once. */}
      {budget !== null && (
        <GiveMonthForm
          reference={crypto.randomUUID()}
          includes={inUnits(budget)}
        />
      )}
      {!aiEnabled() && (
        <p className="muted">
          AI isn't set up here. To turn it on, set AI_PROVIDER and AI_MODEL (see
          the README).
        </p>
      )}
      {aiEnabled() && months.length === 0 && (
        <p className="muted">
          No AI calls yet. They're counted from when this page was added.
        </p>
      )}
      {months.map((month) => (
        <Month
          key={month}
          month={month}
          plan={budget !== null}
          rows={rows.filter((row) => row.month === month)}
        />
      ))}
    </div>
  );
}

export default function AiCostsPage() {
  return (
    <>
      <h1 className="mb-2 text-2xl font-semibold">AI costs</h1>
      <p className="muted mb-6">
        Worked out from the tokens each call used and the prices in
        AI_PRICE_INPUT and AI_PRICE_OUTPUT, before any free allowance from your
        AI provider. Months start at midnight UTC.
      </p>
      <Suspense fallback={<p className="muted">Loading…</p>}>
        <Costs />
      </Suspense>
    </>
  );
}
