"use client";

import { useActionState } from "react";
import { SubmitButton } from "@/components/submit-button";
import {
  dismissDraftAction,
  type FormState,
  moveToLibraryAction,
} from "../actions";

/**
 * Move something waiting to the library or a project in it, or dismiss it. A
 * dangerous link moves as it is, without being opened.
 */
export function SortButtons({
  id,
  dangerous,
  projects,
}: {
  id: string;
  dangerous: boolean;
  projects: { id: string; name: string }[];
}) {
  const [state, keep] = useActionState(
    moveToLibraryAction.bind(null, id, dangerous),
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
              aria-label="Project"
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
          <SubmitButton
            pending="Moving…"
            className={dangerous ? "button-outline" : "button"}
          >
            {dangerous ? "Move to library anyway" : "Move to library"}
          </SubmitButton>
        </form>
        <form action={dismissDraftAction.bind(null, id)}>
          <SubmitButton
            pending="…"
            className={dangerous ? "button" : "muted hover:text-red-600"}
          >
            {dangerous ? "Delete" : "Dismiss"}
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
