"use client";

import { useActionState } from "react";
import { SubmitButton } from "@/components/submit-button";
import type { FormState } from "../../actions";

/** Decides something about a site, by its name. */
export function SiteForm({
  action: decide,
  label,
  pending,
}: {
  action: (state: FormState, form: FormData) => Promise<FormState>;
  label: string;
  pending: string;
}) {
  const [state, action] = useActionState(decide, {} as FormState);
  return (
    <form action={action}>
      <div className="flex gap-2">
        <input
          name="site"
          required
          maxLength={2000}
          defaultValue={state.values?.site}
          placeholder="example.com"
          aria-label={`${label}: its name`}
          className="input"
        />
        <SubmitButton pending={pending} className="button shrink-0">
          {label}
        </SubmitButton>
      </div>
      {state.error && (
        <p role="alert" className="mt-1 text-sm text-red-600">
          {state.error}
        </p>
      )}
      {state.message && (
        <p role="status" className="muted mt-1">
          {state.message}
        </p>
      )}
    </form>
  );
}
