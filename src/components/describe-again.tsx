"use client";

import { useEffect, useRef, useState } from "react";
import { describeAgainAction } from "@/app/actions";

/** Describes saves again that only have basic details, one at a time. */
export function DescribeAgain({ itemIds }: { itemIds: string[] }) {
  const [progress, setProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  async function run() {
    setError(null);
    let failures = 0;
    for (const [i, id] of itemIds.entries()) {
      if (!mounted.current) return;
      setProgress(`Describing ${i + 1} of ${itemIds.length}…`);
      const problem = await describeAgainAction(id).then(
        (state) => state.error,
        () => "Couldn't reach Kepthive. Try again.",
      );
      failures = problem ? failures + 1 : 0;
      if (problem) setError(problem);
      // One bad page is skipped; two in a row means the AI itself is failing.
      if (failures === 2) break;
    }
    setProgress(null);
  }

  const one = itemIds.length === 1;
  return (
    <div className="card mt-4 flex flex-wrap items-center justify-between gap-3 text-sm">
      <div>
        <p>
          {itemIds.length} {one ? "save has" : "saves have"} only basic details,
          because the AI was off or failing.
        </p>
        {error && (
          <p className="mt-1 text-red-600" role="alert">
            {error}
          </p>
        )}
      </div>
      <button
        type="button"
        onClick={run}
        disabled={progress !== null}
        className="button"
      >
        {progress ?? "Describe with AI"}
      </button>
    </div>
  );
}
