"use client";

import { useActionState, useState, useTransition } from "react";
import {
  type FormState,
  instructionsAction,
  suggestInstructionsAction,
} from "@/app/actions";

/** Edit how the AI writes your private summaries, with a suggestion button. */
export function InstructionsForm({
  projectId,
  initial,
  placeholder,
}: {
  projectId: string | null;
  initial: string | null;
  placeholder: string;
}) {
  const [text, setText] = useState(initial ?? "");
  const [state, action, saving] = useActionState(
    instructionsAction.bind(null, projectId),
    {} as FormState,
  );
  const [hint, setHint] = useState<string>();
  const [suggesting, startSuggest] = useTransition();

  const suggest = () =>
    startSuggest(async () => {
      const result = await suggestInstructionsAction(projectId);
      if (result.values?.instructions) {
        setText(result.values.instructions);
        setHint("Suggested from your saves. Edit it, then save.");
      } else setHint(result.error);
    });

  return (
    <form action={action} className="space-y-2">
      <textarea
        name="instructions"
        rows={4}
        maxLength={1000}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={placeholder}
        className="input"
      />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={suggest}
          disabled={suggesting}
          className="muted underline"
        >
          {suggesting ? "Suggesting…" : "Suggest from my saves"}
        </button>
        <div className="flex items-center gap-3">
          <span className="muted">{hint ?? state.message}</span>
          <button type="submit" disabled={saving} className="button">
            Save instructions
          </button>
        </div>
      </div>
    </form>
  );
}
