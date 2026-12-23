"use client";

import { useActionState } from "react";
import { SubmitButton } from "@/components/submit-button";
import { domainOf } from "@/lib/urls";
import {
  dismissLinkAction,
  type FormState,
  keepLinkAction,
} from "../../actions";

type Link = {
  id: string;
  link: string;
  url: string;
  title: string | null;
  note: string | null;
};

/** One waiting link: keep it in a project or the library, or dismiss it. */
export function InboxCard({
  link: { id, link, url, title, note },
  added,
  projects,
}: {
  link: Link;
  added: string;
  projects: { id: string; name: string }[];
}) {
  const [state, keep] = useActionState(
    keepLinkAction.bind(null, id),
    {} as FormState,
  );

  return (
    <li className="card flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
      <div className="min-w-0 flex-1 basis-64">
        <a
          href={link}
          target="_blank"
          rel="noreferrer"
          className="line-clamp-2 break-words font-medium hover:underline"
        >
          {title ?? url.replace("https://", "")}
        </a>
        <p className="label mt-1 truncate">
          {domainOf(url)} · {added}
        </p>
        {note && (
          <p className="mt-2 line-clamp-2 border-l-[3px] border-honey bg-honey-soft px-2 py-1 text-xs italic">
            {note}
          </p>
        )}
        {state.error && (
          <p role="alert" className="mt-2 text-sm text-red-600">
            {state.error}
          </p>
        )}
      </div>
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
    </li>
  );
}
