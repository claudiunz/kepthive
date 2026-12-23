"use client";

import { useActionState } from "react";
import { describeAgainAction, type FormState } from "@/app/actions";
import { SubmitButton } from "./submit-button";

/** Describes one saved item with AI: its title, summary, topics and tags. */
export function DescribeButton({ itemId }: { itemId: string }) {
  const [state, action, pending] = useActionState(
    () => describeAgainAction(itemId),
    {} as FormState,
  );

  return (
    <form action={action} className="flex flex-wrap items-center gap-3">
      <SubmitButton pending="Describing…" className="button-outline">
        Describe with AI
      </SubmitButton>
      {state.error && !pending && (
        <span className="text-red-600" role="alert">
          {state.error}
        </span>
      )}
      {state.message && !pending && (
        <span className="muted">{state.message}</span>
      )}
    </form>
  );
}
