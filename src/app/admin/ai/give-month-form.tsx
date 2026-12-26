"use client";

import { useActionState } from "react";
import { type FormState, giveMonthAction } from "../../actions";

/** Gives someone a month of the plan, as if they had paid. */
export function GiveMonthForm({
  reference,
  includes,
}: {
  reference: string;
  // What the month has in it.
  includes: string;
}) {
  const [state, action, pending] = useActionState(
    giveMonthAction.bind(null, reference),
    {} as FormState,
  );

  return (
    <section className="card space-y-3">
      <h2 className="font-medium">Give free AI for a month</h2>
      <p className="muted">
        They get {includes} for one month, as if they had paid. Nobody is
        charged. It replaces any month they have now.
      </p>
      <form action={action} className="flex flex-wrap gap-2">
        <input
          name="account"
          required
          defaultValue={state.values?.account}
          placeholder="Username or email"
          aria-label="Username or email"
          autoComplete="off"
          className="input grow basis-48"
        />
        <button type="submit" disabled={pending} className="button shrink-0">
          {pending ? "Giving…" : "Give month"}
        </button>
      </form>
      <div role="status" className="text-sm">
        {state.error && <p className="text-red-600">{state.error}</p>}
        {state.message && <p>{state.message}</p>}
      </div>
    </section>
  );
}
