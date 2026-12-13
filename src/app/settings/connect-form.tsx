"use client";

import { useActionState } from "react";
import { connectSyncAction, type FormState } from "../actions";

/** An API key from your settings on the hub. */
export function ConnectForm({ host }: { host: string }) {
  const [state, action, pending] = useActionState(
    connectSyncAction,
    {} as FormState,
  );

  return (
    <form action={action} className="space-y-2">
      <input
        name="key"
        type="password"
        required
        autoComplete="off"
        placeholder={`API key from ${host}, kh_…`}
        aria-label="API key"
        className="input font-mono"
      />
      {state.error && <p className="text-sm text-red-600">{state.error}</p>}
      <button type="submit" disabled={pending} className="button">
        {pending ? "Checking…" : "Connect"}
      </button>
    </form>
  );
}
