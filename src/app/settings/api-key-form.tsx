"use client";

import { useActionState, useState } from "react";
import { createApiKeyAction, type FormState } from "../actions";

/** Creates an API key and shows it once, with a copy button. */
export function ApiKeyForm() {
  const [state, action, pending] = useActionState(
    createApiKeyAction,
    {} as FormState,
  );
  const [copied, setCopied] = useState(false);
  const key = state.values?.key;

  return (
    <div className="space-y-3">
      <form action={action} className="flex flex-wrap gap-2">
        <input
          name="name"
          required
          maxLength={80}
          defaultValue={key ? "" : state.values?.name}
          placeholder="Key name, e.g. iPhone shortcut"
          aria-label="Key name"
          className="input"
        />
        <input
          name="password"
          type="password"
          required
          placeholder="Your password"
          aria-label="Your password"
          autoComplete="current-password"
          className="input grow basis-48"
        />
        <select
          name="access"
          // Remounted after an error, or it would go back to the first one.
          key={state.values?.access}
          defaultValue={state.values?.access ?? "full"}
          aria-label="What the key can do"
          className="input w-auto"
        >
          <option value="full">Full access</option>
          <option value="read">Can save and read</option>
          <option value="save">Can only save</option>
        </select>
        <button type="submit" disabled={pending} className="button shrink-0">
          {pending ? "Creating…" : "Create key"}
        </button>
      </form>
      {state.error && <p className="text-sm text-red-600">{state.error}</p>}
      {key && (
        <div className="border border-amber-300 bg-amber-50 p-3 text-sm dark:border-amber-500/40 dark:bg-amber-500/10">
          <p className="font-medium">
            Copy your key now. You won't see it again.
          </p>
          <div className="mt-2 flex gap-2">
            <code className="input truncate font-mono">{key}</code>
            <button
              type="button"
              className="button-outline shrink-0"
              onClick={async () => {
                await navigator.clipboard.writeText(key);
                setCopied(true);
                setTimeout(() => setCopied(false), 1000);
              }}
            >
              {copied ? "Copied" : "Copy"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
