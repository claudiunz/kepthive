"use client";

import { useActionState } from "react";
import { type FormState, reportAction } from "@/app/actions";
import type { ReportReason } from "@/db/schema";
import { SubmitButton } from "./submit-button";

const REASONS: { value: ReportReason; label: string }[] = [
  { value: "dangerous", label: "It's malware or phishing" },
  { value: "adult", label: "It's not suitable for people under 18" },
];

/**
 * Reports a link, after asking what's wrong: it's easy to press by mistake. A
 * notice about it then takes this button's place.
 */
export function ReportButton({ itemId }: { itemId: string }) {
  const [state, action] = useActionState(
    reportAction.bind(null, itemId),
    {} as FormState,
  );

  return (
    <details>
      <summary className="muted w-fit cursor-pointer list-none hover:text-red-600">
        Report this link
      </summary>
      <form action={action} className="mt-2">
        <fieldset>
          <legend>What's wrong with it?</legend>
          {REASONS.map(({ value, label }) => (
            <label key={value} className="mt-1 flex items-center gap-2">
              <input type="radio" name="reason" value={value} required />
              {label}
            </label>
          ))}
        </fieldset>
        <p className="mt-2">
          You won't be able to share it. If it's public, a moderator will review
          it.
        </p>
        <SubmitButton
          pending="Reporting…"
          className="mt-1 text-red-600 underline"
        >
          Report it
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
