"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { FormCard } from "@/components/form-card";
import { SubmitButton } from "@/components/submit-button";
import { type FormState, signInCodeAction } from "../../actions";

function Fields({ backup, next }: { backup: boolean; next?: string }) {
  const [state, action] = useActionState(signInCodeAction, {} as FormState);

  return (
    <FormCard title="Enter your code" action={action}>
      <p className="text-sm">
        {backup
          ? "Type one of the backup codes you kept when you turned this on. Each works once."
          : "Open your authenticator app and type the 6 digits it shows for Kepthive."}
      </p>
      {next && <input type="hidden" name="next" value={next} />}
      <input type="hidden" name="kind" value={backup ? "backup" : "app"} />
      <input
        name="code"
        required
        placeholder={backup ? "Backup code" : "6-digit code"}
        aria-label={backup ? "Backup code" : "6-digit code"}
        inputMode={backup ? "text" : "numeric"}
        autoComplete={backup ? "off" : "one-time-code"}
        autoCapitalize="none"
        spellCheck={false}
        className="input font-mono"
      />
      {state.error && (
        <p role="alert" className="text-sm text-red-600">
          {state.error}
        </p>
      )}
      <SubmitButton pending="Checking…" className="button w-full py-3">
        Get in
      </SubmitButton>
    </FormCard>
  );
}

/** next: the page to return to afterwards. */
export function CodeForm({ next }: { next?: string }) {
  const [backup, setBackup] = useState(false);
  return (
    <>
      {/* A new form for each kind, so an error from one never shows on the other. */}
      <Fields key={String(backup)} backup={backup} next={next} />
      <div className="mx-auto mt-6 max-w-md space-y-3 text-center">
        <button
          type="button"
          onClick={() => setBackup(!backup)}
          className="label w-full hover:text-ink"
        >
          {backup ? "Use my authenticator app" : "Use a backup code"}
        </button>
        <Link
          href="/sign-in"
          aria-label="Back to sign in"
          className="label block hover:text-ink"
        >
          Back
        </Link>
      </div>
    </>
  );
}
