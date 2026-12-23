"use client";

import { useActionState } from "react";
import { type FormState, inboxAction } from "../../actions";

/** Paste one link, or a whole window of tabs. */
export function InboxForm() {
  const [state, action, pending] = useActionState(inboxAction, {} as FormState);

  return (
    <form action={action} className="card space-y-2">
      <textarea
        name="url"
        rows={3}
        required
        defaultValue={state.values?.url}
        placeholder="Paste one or more links, one per line"
        aria-label="Links"
        className="input"
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p aria-live="polite" className="text-sm">
          {state.message}
          {state.error && <span className="text-red-600">{state.error}</span>}
        </p>
        <button type="submit" disabled={pending} className="button">
          {pending ? "Adding…" : "Add to Inbox"}
        </button>
      </div>
    </form>
  );
}
