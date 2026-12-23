"use client";

import { useActionState } from "react";
import {
  type FormState,
  removeNoteAction,
  updateNoteAction,
} from "../../../actions";

/** Edit a note, move it to another project, or remove it. */
export function NoteForm({
  note,
  projects,
}: {
  note: { id: string; title: string; body: string; projectId: string | null };
  projects: { id: string; name: string }[];
}) {
  const [state, action, pending] = useActionState(
    updateNoteAction.bind(null, note.id),
    {} as FormState,
  );
  const v = state.values;

  return (
    <form action={action} className="mt-3 space-y-2">
      <div className="flex flex-wrap gap-2">
        <input
          name="title"
          defaultValue={v?.title ?? note.title}
          maxLength={300}
          placeholder="Title (optional)"
          aria-label="Title"
          className="input min-w-40 flex-1"
        />
        {projects.length > 0 && (
          <select
            name="project"
            // Remounted after a save or an error, or it would go back.
            key={v?.project ?? note.projectId}
            defaultValue={v?.project ?? note.projectId ?? ""}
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
      </div>
      <textarea
        name="text"
        rows={10}
        required
        defaultValue={v?.text ?? note.body}
        aria-label="Note"
        className="input"
      />
      <div className="flex items-center justify-end gap-3">
        <p aria-live="polite" className="mr-auto text-sm">
          {state.message}
          {state.error && <span className="text-red-600">{state.error}</span>}
        </p>
        <button
          type="submit"
          formAction={removeNoteAction.bind(null, note.id)}
          formNoValidate
          className="px-2 text-sm text-red-600 hover:underline"
        >
          Remove
        </button>
        <button type="submit" disabled={pending} className="button">
          {pending ? "Updating…" : "Update"}
        </button>
      </div>
    </form>
  );
}
