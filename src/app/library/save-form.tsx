"use client";

import { useActionState } from "react";
import { type FormState, saveAction } from "../actions";

type Project = { id: string; name: string };

export function SaveForm({
  projects,
  projectId,
}: {
  projects: Project[];
  projectId: string | null;
}) {
  const [state, action, pending] = useActionState(saveAction, {} as FormState);

  return (
    <form action={action} className="card space-y-3">
      <input
        name="url"
        type="text"
        inputMode="url"
        defaultValue={state.values?.url}
        placeholder="Link to a post, page, paper or tool"
        className="input"
      />
      <textarea
        name="text"
        rows={3}
        defaultValue={state.values?.text}
        placeholder="Caption or notes (optional)"
        className="input"
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <input name="image" type="file" accept="image/*" className="text-sm" />
        <div className="flex gap-2">
          {projects.length > 0 && (
            <select
              name="project"
              key={projectId}
              defaultValue={projectId ?? ""}
              aria-label="Project"
              className="input w-auto"
            >
              <option value="">General</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          )}
          <button type="submit" disabled={pending} className="button">
            {pending ? "Saving…" : "Save"}
          </button>
        </div>
      </div>
      {state.message && <p className="text-sm">{state.message}</p>}
      {state.error && <p className="text-sm text-red-600">{state.error}</p>}
    </form>
  );
}
