"use client";

import { useActionState } from "react";
import { AskLink } from "@/components/ask-link";
import { Field } from "@/components/field";
import { ShareQuestion } from "@/components/share-question";
import { TagInput } from "@/components/tag-input";
import { MAX_IMAGE_BYTES, shrinkPicture, TOO_LARGE } from "@/lib/pictures";
import { parseTags } from "@/lib/utils";
import { type FormState, saveAction } from "../actions";

type Project = { id: string; name: string };

/** Shrinks the screenshot, if there is one, before sending the form. */
async function shrinkAndSave(
  state: FormState,
  form: FormData,
): Promise<FormState> {
  const image = form.get("image");
  if (image instanceof File && image.size > 0) {
    const small = await shrinkPicture(image);
    if (small.size > MAX_IMAGE_BYTES) {
      form.delete("image");
      const values = [...form].map(([name, value]) => [name, String(value)]);
      return { error: TOO_LARGE, values: Object.fromEntries(values) };
    }
    form.set("image", small);
  }
  return saveAction(state, form);
}

/** A single "paste a link" bar; notes, tags and the rest open on demand. */
export function SaveForm({
  projects,
  projectId,
  tags,
  ai,
}: {
  projects: Project[];
  projectId: string | null;
  // The tags to suggest.
  tags: string[];
  // Without AI, you add tags yourself.
  ai: boolean;
}) {
  const [state, action, pending] = useActionState(
    shrinkAndSave,
    {} as FormState,
  );
  const v = state.values;
  // Keep the extras open when a failed save brought back what you typed in them.
  const extras = Boolean(v?.text || v?.tags);

  return (
    <>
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
            <span className="group-open:hidden">+ Notes, tags</span>
            <span className="hidden group-open:inline">− Fewer options</span>
          </summary>
          <div className="space-y-2 pt-2">
            <Field label={ai ? "Caption or notes" : "Notes"} id="new-notes">
              <textarea
                id="new-notes"
                name="text"
                rows={3}
                defaultValue={v?.text}
                placeholder={
                  ai ? "Optional" : "Optional. A link in here is saved too."
                }
                className="input"
              />
            </Field>
            <div className="flex flex-wrap items-start gap-2">
              <Field label="Tags" id="new-tags" className="min-w-48 flex-1">
                <TagInput
                  id="new-tags"
                  value={parseTags(v?.tags)}
                  suggestions={tags}
                />
              </Field>
              {projects.length > 0 && (
                <Field label="Jar" id="new-jar">
                  <select
                    id="new-jar"
                    name="project"
                    key={projectId}
                    defaultValue={projectId ?? ""}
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
          <div className="px-3 pb-2">
            <AskLink state={state} pending={pending} />
          </div>
        )}
      </form>
      {state.shareOffer && (
        <div className="mt-4">
          <ShareQuestion
            key={state.shareOffer.itemId}
            offer={state.shareOffer}
          />
        </div>
      )}
    </>
  );
}
