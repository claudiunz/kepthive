"use client";

import { useActionState, useState } from "react";
import { contributeAction, type FormState } from "@/app/actions";
import { Field } from "@/components/field";
import { type CategoryTree, TopicPicker } from "@/components/topic-picker";
import type { ContributionKind } from "@/db/schema";

const BODY_LABELS: Record<ContributionKind, string> = {
  pick: "Why you kept it",
  review: "Your review",
  tip: "Your tip",
  guide: "Your guide",
};

const PLACEHOLDERS: Record<ContributionKind, string> = {
  pick: "In one line (optional)",
  review: "What did you use it for? Would you recommend it?",
  tip: "A tip that saves others time",
  guide: "Step-by-step instructions",
};

/**
 * hub: the hub's host on a self-hosted instance, where shares are published.
 * topics: the item's current topics, which the sharer can confirm or change.
 */
export function ContributeForm({
  itemId,
  hub,
  categories,
  topics,
}: {
  itemId: string;
  hub: string | null;
  categories: CategoryTree;
  topics: string[];
}) {
  const [kind, setKind] = useState<ContributionKind>("pick");
  const [state, action, pending] = useActionState(
    async (prev: FormState, form: FormData) => {
      const result = await contributeAction(itemId, prev, form);
      // The form resets after a successful share; reset the type to match.
      if (!result.error) setKind("pick");
      return result;
    },
    {} as FormState,
  );

  return (
    <form action={action} className="card space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor="kind" className="text-sm font-medium">
          Share publicly{hub && ` on ${hub}`}:
        </label>
        <select
          id="kind"
          name="kind"
          value={kind}
          onChange={(e) => setKind(e.target.value as ContributionKind)}
          className="input w-auto"
        >
          <option value="pick">I kept this</option>
          <option value="review">Review</option>
          <option value="tip">Tip</option>
          <option value="guide">Guide</option>
        </select>
        {kind === "review" && (
          <select
            name="rating"
            aria-label="Rating"
            defaultValue=""
            required
            className="input w-auto"
          >
            <option value="" disabled>
              Rating
            </option>
            {[5, 4, 3, 2, 1].map((n) => (
              <option key={n} value={n}>
                {"★".repeat(n)}
              </option>
            ))}
          </select>
        )}
      </div>
      <Field label={BODY_LABELS[kind]} id="body">
        <textarea
          id="body"
          name="body"
          rows={kind === "guide" ? 8 : kind === "pick" ? 1 : 3}
          placeholder={PLACEHOLDERS[kind]}
          defaultValue={state.values?.body}
          className="input"
        />
      </Field>
      <div className="flex flex-wrap items-center gap-2">
        <span className="muted">Cells:</span>
        <TopicPicker categories={categories} value={topics} />
      </div>
      <div className="flex items-center justify-between">
        <p className="text-sm">
          {state.message}
          {state.error && <span className="text-red-600">{state.error}</span>}
        </p>
        <button type="submit" disabled={pending} className="button">
          Share
        </button>
      </div>
    </form>
  );
}
