"use client";

import { useActionState } from "react";
import { type FormState, saveAction } from "../actions";

type Project = { id: string; name: string };
type Category = { slug: string; name: string };

/** A single "paste a link" bar; notes, category, tags and the rest open on demand. */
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
  const v = state.values;
  // Keep the extras open when a failed save brought back what you typed in them.
  const extras = Boolean(v?.text || v?.category || v?.tags);

  return (
    <form action={action} className="card p-2">
      <div className="flex gap-2">
        <input
          name="url"
          type="text"
          inputMode="url"
          defaultValue={v?.url}
          placeholder="Paste a link to a post, page, paper or tool"
          aria-label="Link"
          className="input border-transparent bg-transparent text-base shadow-none focus:border-transparent focus:ring-0 dark:bg-transparent"
        />
        <button type="submit" disabled={pending} className="button shrink-0">
          {pending ? "Saving…" : "Save"}
        </button>
      </div>

      <details open={extras} className="group px-3 pb-1">
        <summary className="muted cursor-pointer list-none py-1 hover:text-stone-700 dark:hover:text-neutral-200">
          <span className="group-open:hidden">+ Notes, category, tags</span>
          <span className="hidden group-open:inline">− Fewer options</span>
        </summary>
        <div className="space-y-2 pt-2">
          <textarea
            name="text"
            rows={3}
            defaultValue={v?.text}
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
              defaultValue={v?.category ?? ""}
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
              defaultValue={v?.tags}
              placeholder="Your tags, comma separated"
              aria-label="Tags"
              className="input min-w-48 flex-1"
            />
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
          </div>
          {ai && (
            <label className="muted flex items-center gap-2">
              Screenshot
              <input
                name="image"
                type="file"
                accept="image/*"
                className="text-sm file:mr-2 file:rounded-md file:border-0 file:bg-stone-100 file:px-2 file:py-1 file:text-sm dark:file:bg-neutral-800 dark:file:text-neutral-200"
              />
            </label>
          )}
        </div>
      </details>

      {state.message && <p className="px-3 pb-2 text-sm">{state.message}</p>}
      {state.error && (
        <p className="px-3 pb-2 text-sm text-red-600">{state.error}</p>
      )}
    </form>
  );
}
