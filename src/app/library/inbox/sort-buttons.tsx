"use client";

import { useActionState } from "react";
import { SubmitButton } from "@/components/submit-button";
import {
  dismissLinkAction,
  type FormState,
  keepLinkAction,
} from "../../actions";

/** Keep something waiting in a project or the library, or dismiss it. */
export function SortButtons({
  id,
  projects,
}: {
  id: string;
  projects: { id: string; name: string }[];
}) {
  const [state, keep] = useActionState(
    keepLinkAction.bind(null, id),
    {} as FormState,
  );

  return (
    <div>
      <div className="flex items-center gap-3">
        <form action={keep} className="flex items-center gap-2">
          {projects.length > 0 && (
            <select
              name="project"
              // Remounted after an error, or it would go back to General.
              key={state.values?.project}
              defaultValue={state.values?.project ?? ""}
              aria-label="Move to"
              className="input w-auto max-w-44"
            >
              <option value="">General</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          )}
          <SubmitButton pending="Keeping…" className="button">
            Keep
          </SubmitButton>
        </form>
        <form action={dismissLinkAction.bind(null, id)}>
          <SubmitButton pending="…" className="muted hover:text-red-600">
            Dismiss
          </SubmitButton>
        </form>
      </div>
      {state.error && (
        <p role="alert" className="mt-2 max-w-xs text-sm text-red-600">
          {state.error}
        </p>
      )}
    </div>
  );
}
