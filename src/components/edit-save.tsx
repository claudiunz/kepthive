"use client";

import { useActionState } from "react";
import { type FormState, updateSaveAction } from "@/app/actions";
import type { SaveStatus } from "@/db/schema";
import { STATUS_LABELS } from "@/lib/labels";
import { parseTags } from "@/lib/utils";
import { Field } from "./field";
import { SubmitButton } from "./submit-button";
import { TagInput } from "./tag-input";

/** What's yours about a save: its status, jar, tags and private note. */
export function EditSave({
  save,
  projects,
  tags,
  children,
}: {
  save: {
    id: string;
    status: SaveStatus;
    projectId: string | null;
    tags: string[];
    note: string | null;
  };
  // The projects it can move to.
  projects: { id: string; name: string }[];
  // The tags to suggest.
  tags: string[];
  // More buttons, before Update.
  children?: React.ReactNode;
}) {
  const [state, action] = useActionState(
    updateSaveAction.bind(null, save.id),
    {} as FormState,
  );
  const v = state.values;
  const status = v?.status ?? save.status;
  const projectId = v?.project ?? save.projectId ?? "";

  return (
    <form action={action} className="space-y-2">
      <div className="flex flex-wrap items-start gap-x-4 gap-y-2">
        <Field label="What did you do with it?" id={`status-${save.id}`}>
          <select
            id={`status-${save.id}`}
            name="status"
            // Remounted after a change, or it would go back.
            key={status}
            defaultValue={status}
            className="input w-auto"
          >
            {Object.entries(STATUS_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </Field>
        {projects.length > 0 && (
          <Field label="Jar" id={`jar-${save.id}`}>
            <select
              id={`jar-${save.id}`}
              name="project"
              key={projectId}
              defaultValue={projectId}
              className="input w-auto"
            >
              <option value="">General</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label="Tags" id={`tags-${save.id}`} className="min-w-40 flex-1">
          <TagInput
            id={`tags-${save.id}`}
            value={v ? parseTags(v.tags) : save.tags}
            suggestions={tags}
          />
        </Field>
      </div>
      <Field label="Private note" id={`note-${save.id}`}>
        <textarea
          id={`note-${save.id}`}
          name="note"
          rows={3}
          defaultValue={v?.note ?? save.note ?? ""}
          placeholder="Only you can see it"
          className="input min-h-20 field-sizing-content"
        />
      </Field>
      <div className="flex items-center justify-end gap-2">
        <p aria-live="polite" className="mr-auto text-sm">
          {state.message}
          {state.error && <span className="text-red-600">{state.error}</span>}
        </p>
        {children}
        <SubmitButton pending="Updating…" className="button">
          Update
        </SubmitButton>
      </div>
    </form>
  );
}
