"use client";

import { useActionState } from "react";
import { type FormState, syncAction } from "@/app/actions";

/** Sends a save (or, without one, every changed save) to the hub. */
export function SyncButton({
  saveId,
  label,
  className = "muted hover:text-stone-900 dark:hover:text-neutral-100",
}: {
  saveId: string | null;
  label: string;
  className?: string;
}) {
  const [state, action, pending] = useActionState(
    () => syncAction(saveId),
    {} as FormState,
  );

  return (
    <form action={action} className="flex items-center gap-2">
      <button type="submit" disabled={pending} className={className}>
        {pending ? "Sending…" : label}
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
