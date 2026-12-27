"use client";

import Link from "next/link";
import { useActionState, useEffect, useState } from "react";
import { AskLink } from "@/components/ask-link";
import { Field } from "@/components/field";
import { ShareQuestion } from "@/components/share-question";
import { TagInput } from "@/components/tag-input";
import { parseTags } from "@/lib/utils";
import { draftAction, type FormState, saveAction } from "../actions";

type Project = { id: string; name: string };

/** Save files it now; the Drafts button only drops the link, to sort later. */
const submit = (state: FormState, form: FormData) =>
  form.has("draft") ? draftAction(state, form) : saveAction(state, form);

/** The link, ready to save with one press; a note, tags and project if you want. */
export function QuickSave({
  url,
  title,
  note,
  projects,
  tags,
}: {
  url: string;
  title: string;
  note: string;
  projects: Project[];
  // The tags to suggest.
  tags: string[];
}) {
  const [state, action, pending] = useActionState(submit, {} as FormState);
  const [answered, setAnswered] = useState(false);
  const v = state.values;
  const done = state.message && (!state.shareOffer || answered);

  // Opened by the bookmarklet as a small window: close it once there's nothing
  // left to do in it.
  useEffect(() => {
    if (!done || !window.opener) return;
    const timer = setTimeout(() => window.close(), 1500);
    return () => clearTimeout(timer);
  }, [done]);

  if (state.message) {
    return (
      <div className="space-y-4">
        <div className="card space-y-3 text-center">
          <p className="text-lg">{state.message}</p>
          <Link
            href={state.draft ? "/nectar" : "/honey"}
            className="muted underline"
          >
            {state.draft ? "Open your nectar" : "Open your honey"}
          </Link>
        </div>
        {state.shareOffer && (
          <ShareQuestion
            offer={state.shareOffer}
            onAnswer={() => setAnswered(true)}
          />
        )}
      </div>
    );
  }

  return (
    <form action={action} className="card space-y-3">
      <div>
        <h1 className="text-2xl">Save to Kepthive</h1>
        {title && <p className="muted mt-1 line-clamp-2">{title}</p>}
      </div>
      <Field label="Link" id="url">
        <input
          id="url"
          name="url"
          type="text"
          inputMode="url"
          defaultValue={v?.url ?? url}
          placeholder="https://"
          className="input"
        />
      </Field>
      <Field label="Notes" id="notes">
        <textarea
          id="notes"
          name="text"
          rows={3}
          defaultValue={v?.text ?? note}
          placeholder="Optional"
          className="input"
        />
      </Field>
      <div className="flex flex-wrap items-start gap-2">
        <Field label="Tags" id="tags" className="min-w-40 flex-1">
          <TagInput id="tags" value={parseTags(v?.tags)} suggestions={tags} />
        </Field>
        {projects.length > 0 && (
          <Field label="Jar" id="jar">
            <select
              id="jar"
              name="project"
              defaultValue={v?.project ?? ""}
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
      <AskLink state={state} pending={pending} />
      <button
        type="submit"
        disabled={pending}
        // biome-ignore lint/a11y/noAutofocus: this page exists to press Save; Enter does it.
        autoFocus
        className="button w-full"
      >
        {pending ? "Saving…" : "Save"}
      </button>
      <input type="hidden" name="title" value={title} />
      <button
        type="submit"
        name="draft"
        value="1"
        disabled={pending}
        className="button-outline w-full"
      >
        Add to nectar
      </button>
      <p className="muted text-center">
        Nectar keeps the link and note as a draft, to sort later.
      </p>
    </form>
  );
}
