"use client";

import Link from "next/link";
import { useActionState, useEffect } from "react";
import { AskLink } from "@/components/ask-link";
import { type FormState, inboxAction, saveAction } from "../actions";

type Project = { id: string; name: string };

/** Save files it now; the Inbox button only drops the link, to sort later. */
const submit = (state: FormState, form: FormData) =>
  form.has("inbox") ? inboxAction(state, form) : saveAction(state, form);

/** The link, ready to save with one press; a note, tags and project if you want. */
export function QuickSave({
  url,
  title,
  note,
  projects,
}: {
  url: string;
  title: string;
  note: string;
  projects: Project[];
}) {
  const [state, action, pending] = useActionState(submit, {} as FormState);
  const v = state.values;

  // Opened by the bookmarklet as a small window: close it once saved.
  useEffect(() => {
    if (!state.message || !window.opener) return;
    const timer = setTimeout(() => window.close(), 1500);
    return () => clearTimeout(timer);
  }, [state.message]);

  if (state.message) {
    return (
      <div className="card space-y-3 text-center">
        <p className="text-lg">{state.message}</p>
        <Link
          href={state.inbox ? "/library/inbox" : "/library"}
          className="muted underline"
        >
          {state.inbox ? "Open your Inbox" : "Open your library"}
        </Link>
      </div>
    );
  }

  return (
    <form action={action} className="card space-y-3">
      <div>
        <h1 className="text-2xl">Save to Kepthive</h1>
        {title && <p className="muted mt-1 line-clamp-2">{title}</p>}
      </div>
      <input
        name="url"
        type="text"
        inputMode="url"
        defaultValue={v?.url ?? url}
        placeholder="Link"
        aria-label="Link"
        className="input"
      />
      <textarea
        name="text"
        rows={3}
        defaultValue={v?.text ?? note}
        placeholder="Notes (optional)"
        aria-label="Notes"
        className="input"
      />
      <div className="flex flex-wrap gap-2">
        <input
          name="tags"
          defaultValue={v?.tags}
          placeholder="Your tags, comma separated"
          aria-label="Tags"
          className="input min-w-40 flex-1"
        />
        {projects.length > 0 && (
          <select
            name="project"
            defaultValue={v?.project ?? ""}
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
        name="inbox"
        value="1"
        disabled={pending}
        className="button-outline w-full"
      >
        Add to Inbox
      </button>
      <p className="muted text-center">
        The Inbox keeps the link and note, to sort later.
      </p>
    </form>
  );
}
