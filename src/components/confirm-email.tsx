"use client";

import { useActionState } from "react";
import { type FormState, sendConfirmLinkAction } from "@/app/actions";
import { SubmitButton } from "./submit-button";

/** Says that an account's email isn't confirmed yet, and sends a link for it. */
export function ConfirmEmail({ email }: { email: string }) {
  const [state, action] = useActionState(
    sendConfirmLinkAction,
    {} as FormState,
  );
  return (
    <form
      action={action}
      className="border-b-[1.5px] border-ink bg-honey-soft text-sm text-ink"
    >
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-3 sm:px-6">
        {state.error ? (
          <p role="alert">{state.error}</p>
        ) : state.message ? (
          <p role="status" className="wrap-anywhere">
            {state.message}
          </p>
        ) : (
          <p className="wrap-anywhere">
            Confirm that <strong className="font-medium">{email}</strong> is
            yours, with the link we email you. Until then you can save, but not
            share, follow or connect apps.
          </p>
        )}
        <SubmitButton pending="Sending…" className="button-outline py-2">
          Email me a link
        </SubmitButton>
      </div>
    </form>
  );
}
