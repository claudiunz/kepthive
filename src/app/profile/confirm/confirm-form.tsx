"use client";

import Link from "next/link";
import { useActionState } from "react";
import { FormCard } from "@/components/form-card";
import { SubmitButton } from "@/components/submit-button";
import { confirmOwnEmailAction, type FormState } from "../../actions";

/** Asks to press a button, as some email apps open every link to check it. */
export function ConfirmForm({
  token,
  email,
  confirmed,
}: {
  token: string;
  email: string;
  confirmed: boolean;
}) {
  const [state, action] = useActionState(
    confirmOwnEmailAction,
    {} as FormState,
  );

  return (
    <FormCard title="Confirm your email" action={action}>
      {confirmed ? (
        <p role="status" className="text-sm">
          Your email is confirmed.
        </p>
      ) : (
        <>
          <p className="text-sm">
            You're signed in as{" "}
            <strong className="break-all font-medium">{email}</strong>. Is this
            your account?
          </p>
          <input type="hidden" name="token" value={token} />
          {state.error && (
            <p role="alert" className="text-sm text-red-600">
              {state.error}
            </p>
          )}
          <SubmitButton pending="Confirming…" className="button w-full py-3">
            Confirm my email
          </SubmitButton>
        </>
      )}
      <Link
        href="/honey"
        className="label block pt-2 text-center hover:text-ink"
      >
        Go to your honey
      </Link>
    </FormCard>
  );
}
