"use client";

import { useActionState } from "react";
import { SubmitButton } from "@/components/submit-button";
import {
  deleteAccountAction,
  detailsAction,
  emailAction,
  type FormState,
  passwordAction,
} from "../actions";

/** A labelled input. */
function Field({
  label,
  hint,
  ...input
}: { label: string; hint?: string } & React.ComponentProps<"input">) {
  return (
    <label className="block space-y-1 text-sm">
      <span>{label}</span>
      <input required className="input" {...input} />
      {hint && <span className="muted block">{hint}</span>}
    </label>
  );
}

/** Asked again before changing what you sign in with. */
const CurrentPassword = () => (
  <Field
    label="Current password"
    name="password"
    type="password"
    autoComplete="current-password"
  />
);

/** How it went. */
function Result({ state }: { state: FormState }) {
  if (state.error)
    return (
      <p role="alert" className="text-sm text-red-600">
        {state.error}
      </p>
    );
  if (!state.message) return null;
  return (
    <p role="status" className="text-sm">
      {state.message}
    </p>
  );
}

export function DetailsForm({
  name,
  username,
}: {
  name: string;
  username: string;
}) {
  const [state, action] = useActionState(detailsAction, {} as FormState);
  return (
    <form action={action} className="max-w-md space-y-3">
      <Field
        label="Name"
        name="name"
        maxLength={80}
        defaultValue={state.values?.name ?? name}
        autoComplete="name"
      />
      <Field
        label="Username"
        name="username"
        minLength={3}
        maxLength={30}
        pattern="[a-zA-Z0-9_.]+"
        title="Letters, numbers, dots and underscores"
        defaultValue={state.values?.username ?? username}
        autoComplete="username"
        hint="If you change it, your public page moves: links to the old one stop working, and someone else can take the old name."
      />
      <Result state={state} />
      <SubmitButton pending="Saving…" className="button">
        Save
      </SubmitButton>
    </form>
  );
}

export function EmailForm() {
  const [state, action] = useActionState(emailAction, {} as FormState);
  return (
    <form action={action} className="max-w-md space-y-3">
      <Field
        label="New email"
        name="email"
        type="email"
        defaultValue={state.values?.email}
        autoComplete="email"
      />
      <CurrentPassword />
      <Result state={state} />
      <SubmitButton pending="Checking…" className="button">
        Change email
      </SubmitButton>
    </form>
  );
}

/** changed: they come from setting a new password here. */
export function PasswordForm({ changed }: { changed: boolean }) {
  const [state, action] = useActionState(
    passwordAction,
    (changed
      ? {
          message:
            "Your password is changed, and your other devices are signed out.",
        }
      : {}) as FormState,
  );
  return (
    <form action={action} className="max-w-md space-y-3">
      <CurrentPassword />
      <Field
        label="New password"
        name="new-password"
        type="password"
        minLength={8}
        maxLength={128}
        autoComplete="new-password"
        hint="At least 8 characters."
      />
      <Result state={state} />
      <SubmitButton pending="Saving…" className="button">
        Change password
      </SubmitButton>
    </form>
  );
}

/**
 * Folded, so that deleting takes a click to open it, the password and another
 * click. needsCode: they turned on two-factor sign-in.
 */
export function DeleteForm({ needsCode }: { needsCode: boolean }) {
  const [state, action] = useActionState(deleteAccountAction, {} as FormState);
  return (
    <details>
      <summary className="button-outline cursor-pointer list-none">
        Delete my account
      </summary>
      <form action={action} className="mt-4 max-w-md space-y-3">
        <CurrentPassword />
        {needsCode && (
          <Field
            label="Two-factor code"
            name="code"
            autoComplete="one-time-code"
            autoCapitalize="none"
            spellCheck={false}
            hint="The 6 digits your authenticator app shows, or a backup code."
          />
        )}
        <Result state={state} />
        <SubmitButton pending="Deleting…" className="button">
          Delete it for good
        </SubmitButton>
      </form>
    </details>
  );
}
