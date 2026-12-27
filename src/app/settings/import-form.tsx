"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { ImportResult } from "@/lib/imports";

type Progress = { described: number; left: number; limited: string | null };

/**
 * Imports a file of links, then describes them a few at a time while this
 * page is open. Closing it is fine: the rest are described over time.
 */
export function ImportForm() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const [result, setResult] = useState<ImportResult>();
  const [progress, setProgress] = useState<Progress>();
  const stopped = useRef(false);

  useEffect(
    () => () => {
      stopped.current = true;
    },
    [],
  );

  async function describe() {
    let described = 0;
    while (!stopped.current) {
      const response = await fetch("/api/imports/describe", { method: "POST" });
      if (!response.ok) return;
      const step = (await response.json()) as Progress;
      described += step.described;
      setProgress({ ...step, described });
      if (!step.left || step.limited || !step.described) return;
    }
  }

  async function submit(form: FormData) {
    setPending(true);
    setError(undefined);
    setResult(undefined);
    setProgress(undefined);
    try {
      const response = await fetch("/api/imports", {
        method: "POST",
        body: form,
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(data.error ?? "Couldn't import that. Try again.");
        return;
      }
      setResult(data as ImportResult);
      if (data.added) void describe();
    } catch {
      setError("Couldn't reach the server. Try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="space-y-3">
      <form action={submit} className="flex flex-wrap gap-2">
        <input
          type="file"
          name="file"
          required
          accept=".html,.htm,.csv,.json,text/html,text/csv,application/json"
          aria-label="File to import"
          className="input"
        />
        <button type="submit" disabled={pending} className="button shrink-0">
          {pending ? "Importing…" : "Import"}
        </button>
      </form>
      {error && <p className="text-sm text-red-600">{error}</p>}
      {result && (
        <div className="space-y-1 text-sm">
          <p>
            Imported <strong>{result.added}</strong> of {result.found} links
            from {result.source}
            {result.existing > 0 && <>, {result.existing} already saved</>}.{" "}
            <Link href="/honey" className="underline">
              See your honey
            </Link>
          </p>
          {result.refused > 0 && (
            <p className="muted">
              {result.refused} left out: they're for adults only, or on sites
              that aren't allowed here.
            </p>
          )}
          {result.unchecked > 0 && (
            <p className="muted">
              {result.unchecked} left out, as some sites couldn't be checked
              just now. Import the same file again in a few minutes.
            </p>
          )}
          {result.postponed > 0 && (
            <p className="muted">
              {result.postponed} more are over today's limit. Import the same
              file again tomorrow to add them.
            </p>
          )}
          {progress && (
            <p className="muted">
              {progress.left
                ? `Described ${progress.described}, ${progress.left} to go. ${
                    progress.limited ??
                    "Keep this page open, or come back later: the rest are described over time."
                  }`
                : `Described ${progress.described}. All done.`}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
