"use client";

import { useFormStatus } from "react-dom";

/** A submit button that shows progress while its form's action runs. */
export function SubmitButton({
  children,
  pending,
  className,
}: {
  children: React.ReactNode;
  pending: string;
  className?: string;
}) {
  const { pending: busy } = useFormStatus();
  return (
    <button type="submit" disabled={busy} className={className}>
      {busy ? pending : children}
    </button>
  );
}
