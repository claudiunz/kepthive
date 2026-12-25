"use client";

import Link from "next/link";
import { useActionState } from "react";
import { LibraryCard } from "@/components/library-card";
import { SubmitButton } from "@/components/submit-button";
import { type FormState, resetPasswordAction } from "../../actions";

export function ResetForm({ token }: { token: string }) {
  const [state, action] = useActionState(resetPasswordAction, {} as FormState);

  return (
    <LibraryCard title="Set a new password" action={action}>
      <p className="text-sm">
        You'll be signed out everywhere, and can then sign in with the new
        password.
      </p>
      <input type="hidden" name="token" value={token} />
      <input
        name="password"
        type="password"
        required
        minLength={8}
        maxLength={128}
        placeholder="New password, at least 8 characters"
        aria-label="New password"
        autoComplete="new-password"
        className="input"
      />
      {state.error && (
        <p role="alert" className="text-sm text-red-600">
          {state.error}
        </p>
      )}
      <SubmitButton pending="Saving…" className="button w-full py-3">
        Set password
      </SubmitButton>
      <Link
        href="/sign-in/forgot"
        className="label block pt-2 text-center hover:text-ink"
      >
        Get a new link
      </Link>
    </LibraryCard>
  );
}
