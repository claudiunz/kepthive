"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { contributeAction, type FormState } from "@/app/actions";
import { MAX_PICK_NOTE } from "@/lib/labels";
import type { ShareOffer } from "@/lib/sharing";
import { Field } from "./field";

/**
 * Asks, right after a save, whether to share it too. Nothing is shared until
 * Share is pressed. onAnswer: called after sharing, or "Not now".
 */
export function ShareQuestion({
  offer: { itemId, hub },
  onAnswer,
}: {
  offer: ShareOffer;
  onAnswer?: () => void;
}) {
  const [declined, setDeclined] = useState(false);
  const [state, action, pending] = useActionState(
    async (prev: FormState, form: FormData) => {
      const result = await contributeAction(itemId, prev, form);
      if (!result.error) onAnswer?.();
      return result;
    },
    {} as FormState,
  );

  if (declined) return null;
  if (state.message) {
    return (
      <p role="status" className="card text-sm">
        Shared with the hive.{" "}
        <Link href={`/items/${itemId}`} className="underline">
          See its page
        </Link>
      </p>
    );
  }

  return (
    <form action={action} className="card space-y-3 text-left">
      <div>
        <h2 className="font-medium">Share this with the hive?</h2>
        <p className="muted">
          It's private now. If you share it, everyone{hub && ` on ${hub}`} can
          see the link, your name and what you write here.
        </p>
      </div>
      <input type="hidden" name="kind" value="pick" />
      <Field label="Why you kept it" id="share-why">
        <input
          id="share-why"
          name="body"
          type="text"
          maxLength={MAX_PICK_NOTE}
          defaultValue={state.values?.body}
          placeholder="In one line (optional)"
          className="input"
        />
      </Field>
      {state.error && (
        <p role="alert" className="text-sm text-red-600">
          {state.error}
        </p>
      )}
      <div className="flex items-center gap-4">
        <button type="submit" disabled={pending} className="button">
          {pending ? "Sharing…" : "Share"}
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() => {
            setDeclined(true);
            onAnswer?.();
          }}
          className="muted hover:text-stone-900 dark:hover:text-neutral-100"
        >
          Not now
        </button>
      </div>
    </form>
  );
}
