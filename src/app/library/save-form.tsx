"use client";

import { useActionState } from "react";
import { type FormState, saveAction } from "../actions";

export function SaveForm() {
  const [state, action, pending] = useActionState(saveAction, {} as FormState);

  return (
    <form action={action} className="card space-y-3">
      <input
        name="url"
        type="text"
        inputMode="url"
        defaultValue={state.values?.url}
        placeholder="Link to a post, page or tool"
        className="input"
      />
      <textarea
        name="text"
        rows={3}
        defaultValue={state.values?.text}
        placeholder="Caption or notes (optional)"
        className="input"
      />
      <div className="flex items-center justify-between gap-3">
        <input name="image" type="file" accept="image/*" className="text-sm" />
        <button type="submit" disabled={pending} className="button">
          {pending ? "Saving…" : "Save"}
        </button>
      </div>
      {state.message && <p className="text-sm">{state.message}</p>}
      {state.error && <p className="text-sm text-red-600">{state.error}</p>}
    </form>
  );
}
