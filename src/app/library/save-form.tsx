"use client";

import { useActionState } from "react";
import { type FormState, saveAction } from "../actions";

type Project = { id: string; name: string };
type Category = { slug: string; name: string };

export function SaveForm({
  projects,
  projectId,
  categories,
  ai,
}: {
  projects: Project[];
  projectId: string | null;
  categories: (Category & { children: Category[] })[];
  // Without AI, you pick the category and tags yourself.
  ai: boolean;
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
        placeholder={
          ai
            ? "Caption or notes (optional)"
            : "Notes (optional). A link in here is saved too."
        }
        className="input"
      />
      <div className="flex flex-wrap gap-2">
        <select
          name="category"
          defaultValue={state.values?.category ?? ""}
          aria-label="Category"
          className="input w-auto"
        >
          <option value="">{ai ? "Category: AI picks" : "Category"}</option>
          {categories.map((c) => (
            <optgroup key={c.slug} label={c.name}>
              <option value={c.slug}>{c.name}</option>
              {c.children.map((child) => (
                <option key={child.slug} value={child.slug}>
                  {child.name}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
        <input
          name="tags"
          defaultValue={state.values?.tags}
          placeholder="Your tags, comma separated"
          className="input min-w-48 flex-1"
        />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        {ai ? (
          <input
            name="image"
            type="file"
            accept="image/*"
            aria-label="Screenshot"
            className="text-sm"
          />
        ) : (
          <span />
        )}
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
