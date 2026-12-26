"use client";

import { type ReactNode, useActionState } from "react";
import { describeAgainAction, type FormState } from "@/app/actions";
import { AiButton } from "./ai-button";

/**
 * Describes one saved item with AI: its title, summary, topics and tags. It's
 * a row in a grid: the button, what goes beside it, and below them what
 * happened.
 */
export function DescribeButton({
  itemId,
  children,
}: {
  itemId: string;
  children: ReactNode;
}) {
  const [state, action, pending] = useActionState(
    () => describeAgainAction(itemId),
    {} as FormState,
  );

  return (
    <form action={action} className="contents">
      <AiButton pending="Describing…">Describe with AI</AiButton>
      {children}
      {state.error && !pending && (
        <p className="col-span-full text-red-600" role="alert">
          {state.error}
        </p>
      )}
      {state.message && !pending && (
        <p className="muted col-span-full">{state.message}</p>
      )}
    </form>
  );
}
