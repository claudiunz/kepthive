"use client";

import { useActionState } from "react";
import { type FormState, reportAction } from "@/app/actions";
import { SubmitButton } from "./submit-button";

/**
 * Reports a link as dangerous, after asking: it's easy to press by mistake. The
 * warning then takes this button's place.
 */
export function ReportButton({ itemId }: { itemId: string }) {
  const [state, action] = useActionState(
    () => reportAction(itemId),
    {} as FormState,
  );

  return (
    <details>
      <summary className="muted w-fit cursor-pointer list-none hover:text-red-600">
        Report as dangerous
      </summary>
      <form action={action} className="mt-2">
        <p>
          Is this link malware or phishing? You'll see a warning on it, and if
          it's public, a moderator will review it.
        </p>
        <SubmitButton
          pending="Reporting…"
          className="mt-1 text-red-600 underline"
        >
          Yes, report it
        </SubmitButton>
        {state.error && (
          <p role="alert" className="mt-1 text-red-600">
            {state.error}
          </p>
        )}
      </form>
    </details>
  );
}
