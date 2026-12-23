"use client";

import { useActionState } from "react";
import { type FormState, summariseAction } from "@/app/actions";
import { SubmitButton } from "./submit-button";

/** Writes a save's private summary, and says so if it fails. */
export function SummariseButton({
  saveId,
  label,
}: {
  saveId: string;
  label: string;
}) {
  const [state, action, pending] = useActionState(
    () => summariseAction(saveId),
    {} as FormState,
  );

  return (
    <form action={action} className="max-w-64 text-right">
      <SubmitButton
        pending="Summarising…"
        className="muted hover:text-stone-900 dark:hover:text-neutral-100"
      >
        {label}
      </SubmitButton>
      {state.error && !pending && (
        <p className="text-xs text-red-600" role="alert">
          {state.error}
        </p>
      )}
    </form>
  );
}
