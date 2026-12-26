"use client";

import Link from "next/link";
import { useActionState } from "react";
import { FormCard } from "@/components/form-card";
import { SubmitButton } from "@/components/submit-button";
import { TurnstileWidget } from "@/components/turnstile";
import { type FormState, requestResetAction } from "../../actions";

/**
 * canEmail: whether this instance can email a link.
 * captchaKey: the Turnstile site key, when there's a captcha.
 */
export function ForgotForm({
  canEmail,
  captchaKey,
}: {
  canEmail: boolean;
  captchaKey: string | null;
}) {
  const [state, action] = useActionState(requestResetAction, {} as FormState);

  return (
    <FormCard title="Forgot your password?" action={action}>
      {!canEmail ? (
        <p className="text-sm">
          This Kepthive can't send emails. Ask the person who runs it for a link
          to set a new password. The README explains how, under “Passwords”.
        </p>
      ) : state.message ? (
        <p role="status" className="text-sm">
          {state.message}
        </p>
      ) : (
        <>
          <p className="text-sm">
            We'll email you a link to set a new one. It works for an hour.
          </p>
          <input
            name="email"
            type="email"
            required
            defaultValue={state.values?.email}
            placeholder="Email"
            aria-label="Email"
            autoComplete="email"
            className="input"
          />
          {captchaKey && (
            <TurnstileWidget siteKey={captchaKey} resetKey={state} />
          )}
          {state.error && (
            <p role="alert" className="text-sm text-red-600">
              {state.error}
            </p>
          )}
          <SubmitButton pending="Sending…" className="button w-full py-3">
            Email me a link
          </SubmitButton>
        </>
      )}
      <Link
        href="/sign-in"
        aria-label="Back to sign in"
        className="label block pt-2 text-center hover:text-ink"
      >
        Back
      </Link>
    </FormCard>
  );
}
