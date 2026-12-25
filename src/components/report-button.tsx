"use client";

import { useActionState } from "react";
import { type FormState, reportAction } from "@/app/actions";
import { SubmitButton } from "./submit-button";

/** Reports a link as dangerous. The warning then takes this button's place. */
export function ReportButton({ itemId }: { itemId: string }) {
  const [state, action] = useActionState(
    () => reportAction(itemId),
    {} as FormState,
  );

  return (
    <form action={action}>
      <SubmitButton pending="Reporting…" className="muted hover:text-red-600">
        Report as dangerous
      </SubmitButton>
      {state.error && (
        <p role="alert" className="mt-1 text-sm text-red-600">
          {state.error}
        </p>
      )}
    </form>
  );
}
