"use client";

import Link from "next/link";
import { useActionState } from "react";
import { LibraryCard } from "@/components/library-card";
import { SubmitButton } from "@/components/submit-button";
import { confirmEmailAction, type FormState } from "../../actions";

/**
 * Asks to press a button, as some email apps open every link to check it.
 * email: the new address, or null when the link doesn't work any more.
 */
export function ConfirmForm({
  token,
  email,
}: {
  token: string;
  email: string | null;
}) {
  const [state, action] = useActionState(confirmEmailAction, {} as FormState);

  return (
    <LibraryCard title="Confirm your new email" action={action}>
      {state.message ? (
        <p role="status" className="text-sm">
          {state.message}
        </p>
      ) : state.error || !email ? (
        <p role="alert" className="text-sm text-red-600">
          {state.error ??
            "This link has expired, was already used, or was replaced by a newer one."}
        </p>
      ) : (
        <>
          <p className="text-sm">
            Use <strong className="break-all font-medium">{email}</strong> for
            your Kepthive account? You'll sign in with it from now on.
          </p>
          <input type="hidden" name="token" value={token} />
          <SubmitButton pending="Changing…" className="button w-full py-3">
            Use this email
          </SubmitButton>
        </>
      )}
      <Link
        href="/profile"
        className="label block pt-2 text-center hover:text-ink"
      >
        Go to your profile
      </Link>
    </LibraryCard>
  );
}
