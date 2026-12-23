"use client";

import { useActionState, useState } from "react";
import { type FormState, inboxAction } from "../../actions";

/** Paste one link or a whole window of tabs, or write a note without a link. */
export function InboxForm() {
  const [state, action, pending] = useActionState(inboxAction, {} as FormState);
  const [kind, setKind] = useState<"links" | "note">("links");

  return (
    <form action={action} className="card space-y-2">
      <div className="flex gap-4">
        {(["links", "note"] as const).map((k) => (
          <button
            key={k}
            type="button"
            aria-pressed={kind === k}
            onClick={() => setKind(k)}
            className={`masthead-link ${kind === k ? "masthead-link-active" : ""}`}
          >
            {k === "links" ? "Links" : "Note"}
          </button>
        ))}
      </div>
      {kind === "links" ? (
        <textarea
          key="links"
          name="url"
          rows={3}
          required
          defaultValue={state.values?.url}
          placeholder="Paste one or more links, one per line"
          aria-label="Links"
          className="input"
        />
      ) : (
        <>
          <input
            name="title"
            maxLength={300}
            defaultValue={state.values?.title}
            placeholder="Title (optional)"
            aria-label="Title"
            className="input"
          />
          <textarea
            key="note"
            name="text"
            rows={6}
            required
            defaultValue={state.values?.text}
            placeholder="Something worth keeping that has no link"
            aria-label="Note"
            className="input"
          />
        </>
      )}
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
