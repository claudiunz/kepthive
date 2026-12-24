"use client";

import { useActionState } from "react";
import type { FormState } from "@/app/actions";

/** Sends to the hub, or gets from it. */
export function SyncButton({
  action: run,
  label,
  busy = "Sending…",
  className = "muted hover:text-stone-900 dark:hover:text-neutral-100",
}: {
  action: () => Promise<FormState>;
  label: string;
  busy?: string;
  className?: string;
}) {
  const [state, action, pending] = useActionState(run, {} as FormState);

  return (
    <form action={action} className="flex items-center gap-2">
      <button type="submit" disabled={pending} className={className}>
        {pending ? busy : label}
      </button>
      {state.error && (
        <span className="text-xs text-red-600" role="alert">
          {state.error}
        </span>
      )}
      {state.message && !pending && (
        <span className="muted text-xs">{state.message}</span>
      )}
    </form>
  );
}
