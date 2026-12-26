"use client";

import { useActionState } from "react";
import { type FormState, summariseAction } from "@/app/actions";
import { AiButton } from "./ai-button";

/** Writes a save's private summary, and says so if it fails. */
export function SummariseButton({
  saveId,
  label,
  small,
}: {
  saveId: string;
  label: string;
  small?: boolean;
}) {
  const [state, action, pending] = useActionState(
    () => summariseAction(saveId),
    {} as FormState,
  );

  return (
    <form action={action} className="max-w-64 text-right">
      <AiButton pending="Summarising…" small={small}>
        {label}
      </AiButton>
      {state.error && !pending && (
        <p className="mt-1 text-xs text-red-600" role="alert">
          {state.error}
        </p>
      )}
    </form>
  );
}
