import type { FormState } from "@/app/actions";
import { domainOf } from "@/lib/urls";

/**
 * Inside a save form: what went wrong, or, when the AI read something that
 * shows no link, a question for it. What it read goes back with the link.
 */
export function AskLink({
  state,
  pending,
}: {
  state: FormState;
  pending: boolean;
}) {
  const { error, ask } = state;
  // Still there if the next try fails, e.g. on a mistyped link.
  const read = ask?.read ?? state.values?.read;
  return (
    <>
      {read && <input type="hidden" name="read" value={read} />}
      {error && !ask && <p className="text-sm text-red-600">{error}</p>}
      {ask && (
        <div role="alert" className="space-y-2 text-sm">
          <p>{error}</p>
          {ask.suggestion && (
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="submit"
                name="suggested"
                value={ask.suggestion.url}
                disabled={pending}
                className="button-outline"
              >
                Use {domainOf(ask.suggestion.url)}
              </button>
              <a
                href={ask.suggestion.url}
                target="_blank"
                rel="noreferrer"
                className="underline"
              >
                Check it first: {ask.suggestion.title}
              </a>
            </div>
          )}
          <p className="muted">
            {ask.suggestion ? "Not it? Paste" : "Paste"} the link above and
            press Save. You don't need to add the rest again.
          </p>
        </div>
      )}
    </>
  );
}
