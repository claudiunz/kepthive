"use client";

import { useFormStatus } from "react-dom";
import { Sparkle } from "./sparkle";

/** A button for what the AI does. Without onClick, it submits its form. */
export function AiButton({
  children,
  pending,
  busy,
  onClick,
  small = false,
}: {
  children: React.ReactNode;
  // Shown while it works.
  pending: string;
  // Whether it's working, if that isn't its form's action.
  busy?: boolean;
  onClick?: () => void;
  // For a row of small text, e.g. on a card.
  small?: boolean;
}) {
  const { pending: submitting } = useFormStatus();
  const working = busy ?? submitting;
  return (
    <button
      type={onClick ? "button" : "submit"}
      onClick={onClick}
      disabled={working}
      className={`button-outline button-ai group/ai ${small ? "h-7 gap-1.5 px-2.5 py-0 text-[11px]" : ""}`}
    >
      <Sparkle />
      {working ? pending : children}
    </button>
  );
}
