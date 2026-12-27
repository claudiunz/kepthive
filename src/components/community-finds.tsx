"use client";

import { useActionState, useState, useTransition } from "react";
import { type FormState, findsAction, saveLinkAction } from "@/app/actions";
import type { Related } from "@/lib/related";
import { SignInLink } from "./sign-in-link";
import { Thumb } from "./thumb";

/**
 * What others kept alongside a project or an item, from the hive. It loads
 * on request: on a self-hosted instance that sends your links to the hub.
 * hub: the hub's host when this instance isn't the hub.
 */
export function CommunityFinds({
  scope,
  projectId,
  hub,
}: {
  scope: { projectId: string | null } | { itemId: string };
  // Where a find is saved to.
  projectId: string | null;
  hub: string | null;
}) {
  const [result, setResult] = useState<{ items?: Related[]; error?: string }>();
  const [pending, start] = useTransition();
  const load = () => start(async () => setResult(await findsAction(scope)));

  if (!result?.items) {
    return (
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <button
          type="button"
          onClick={load}
          disabled={pending}
          className="button-outline"
        >
          {pending ? "Looking…" : "See what others kept"}
        </button>
        <span className="muted text-xs">
          {hub
            ? `Sends these links to ${hub} to look them up. Nothing is stored.`
            : "From what bees shared in the hive."}
        </span>
        {result?.error && (
          <span className="text-sm text-red-600" role="alert">
            {result.error}
          </span>
        )}
      </div>
    );
  }

  if (!result.items.length) {
    return (
      <p className="muted">
        Nothing yet: as more bees share what they kept, finds show up here.
      </p>
    );
  }
  return (
    <FindsList
      items={result.items}
      projectId={projectId}
      signedIn
      alongside={"itemId" in scope ? "this" : "yours"}
    />
  );
}

/** Finds from the hive, each with a Save button. A visitor's opens sign-in. */
export function FindsList({
  items,
  projectId = null,
  signedIn,
  alongside = "yours",
}: {
  items: Related[];
  projectId?: string | null;
  signedIn: boolean;
  // What the finds were kept alongside: "yours" or "this".
  alongside?: string;
}) {
  return (
    <ul className="space-y-2">
      {items.map((find) => (
        <Find
          key={find.url}
          find={find}
          projectId={projectId}
          signedIn={signedIn}
          alongside={alongside}
        />
      ))}
    </ul>
  );
}

function Find({
  find,
  projectId,
  signedIn,
  alongside,
}: {
  find: Related;
  projectId: string | null;
  signedIn: boolean;
  alongside: string;
}) {
  const [state, action, pending] = useActionState(
    () => saveLinkAction(find.url, projectId),
    {} as FormState,
  );
  const why =
    find.reason === "kept"
      ? `Kept by ${find.people} ${find.people === 1 ? "bee" : "bees"} who kept ${alongside}`
      : `Popular in ${find.topics[0]?.name ?? "the same cells"}`;

  return (
    <li className="card flex gap-3 p-3">
      <Thumb
        imageUrl={find.imageUrl}
        domain={find.domain}
        className="size-12"
      />
      <div className="min-w-0 flex-1">
        <a
          href={find.url}
          target="_blank"
          rel="noopener noreferrer"
          className="font-medium leading-snug hover:underline"
        >
          {find.title || find.domain}
        </a>
        <p className="line-clamp-2 text-sm text-stone-600 dark:text-neutral-300">
          {find.summary}
        </p>
        <p className="muted mt-1 text-xs">
          {why} · {find.domain}
        </p>
      </div>
      {signedIn ? (
        <form action={action} className="shrink-0 self-center">
          {state.message ? (
            <span className="pill">✓ Saved</span>
          ) : (
            <button type="submit" disabled={pending} className="button-outline">
              {pending ? "Saving…" : "Save"}
            </button>
          )}
          {state.error && (
            <p className="mt-1 max-w-40 text-xs text-red-600">{state.error}</p>
          )}
        </form>
      ) : (
        <SignInLink className="button-outline shrink-0 self-center">
          Save
        </SignInLink>
      )}
    </li>
  );
}
