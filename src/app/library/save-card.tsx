import Link from "next/link";
import { DangerNotice, ReportedNotice } from "@/components/danger-notice";
import { Markdown } from "@/components/markdown";
import { ReportButton } from "@/components/report-button";
import { SummariseButton } from "@/components/summarise-button";
import { SyncButton } from "@/components/sync-button";
import { TagInput } from "@/components/tag-input";
import { Thumb } from "@/components/thumb";
import { SAVE_STATUSES } from "@/db/schema";
import { STATUS_LABELS } from "@/lib/labels";
import type { listSaves } from "@/lib/saves";
import {
  removeSaveAction,
  saveItemAction,
  sendAction,
  updateSaveAction,
} from "../actions";

// Statuses are rubber stamps: red for kept, moss for done, faded for the rest.
const STAMP_STYLES: Record<Row["save"]["status"], string> = {
  kept: "",
  done: "rotate-3 border-moss text-moss",
  later: "-rotate-2 border-ink-3 text-ink-3",
  dropped: "rotate-2 border-ink-3 text-ink-3 line-through",
};

type Row = Awaited<ReturnType<typeof listSaves>>[number];
type Project = { id: string; name: string };

/** One save: a calm card to read, with its edit form one click away. */
export function SaveCard({
  row: { save, item, topics, project, mentions, summary, danger, reported },
  projects,
  tags,
  showProject,
  ai,
  sync,
}: {
  row: Row;
  // The projects this save can move to.
  projects: Project[];
  // The tags to suggest.
  tags: string[];
  showProject: boolean;
  ai: boolean;
  // Whether you've connected to the hub to sync saves to.
  sync: boolean;
}) {
  const warned = danger !== null || reported;
  const meta = [
    item.authors.join(", "),
    item.published?.slice(0, 4),
    item.publisher || item.domain,
    showProject && project?.name,
  ].filter(Boolean);

  return (
    <li className="card">
      {warned && (
        <div className="mb-3">
          {danger ? (
            <DangerNotice host={danger} />
          ) : (
            <ReportedNotice itemId={item.id} />
          )}
        </div>
      )}
      <div className="flex gap-4">
        <Thumb imageUrl={warned ? null : item.imageUrl} domain={item.domain} />
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-3">
            <Link
              href={`/items/${item.id}`}
              className="font-serif text-[22px] leading-[1.1] hover:underline"
            >
              {item.title}
            </Link>
            <span
              className={`stamp mt-1 shrink-0 ${STAMP_STYLES[save.status]}`}
            >
              {STATUS_LABELS[save.status]}
            </span>
          </div>
          <p className="mt-1 line-clamp-2 text-sm text-stone-600 dark:text-neutral-300">
            {item.summary}
          </p>
          <p className="label mt-1.5 truncate">{meta.join(" · ")}</p>
          <TopicList topics={topics} />
          {(save.tags.length > 0 || save.note) && (
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              {save.tags.map((t) => (
                <span key={t} className="pill">
                  #{t}
                </span>
              ))}
              {save.note && (
                <span className="truncate border-l-[3px] border-honey bg-honey-soft px-2 py-1 text-xs italic">
                  {save.note}
                </span>
              )}
            </div>
          )}
        </div>
      </div>

      {mentions.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
          <span className="muted">About:</span>
          {mentions.map((m) =>
            m.saved ? (
              <Link key={m.id} href={`/items/${m.id}`} className="pill">
                {m.title}
              </Link>
            ) : (
              <form
                key={m.id}
                action={saveItemAction.bind(null, m.id, save.projectId)}
              >
                <button
                  type="submit"
                  className="pill hover:bg-amber-100 dark:hover:bg-amber-500/15"
                  title="Save this too"
                >
                  + {m.title}
                </button>
              </form>
            ),
          )}
        </div>
      )}

      {summary && (
        <details className="mt-3 text-sm">
          <summary className="muted cursor-pointer">Summary</summary>
          <div className="mt-2 text-stone-700 dark:text-neutral-300">
            <Markdown>{summary}</Markdown>
          </div>
        </details>
      )}

      <div className="mt-3 flex items-center gap-4 border-t border-dashed border-rule pt-3 text-sm">
        <details className="group w-full">
          <summary className="flex cursor-pointer list-none items-center gap-4">
            <span className="muted hover:text-stone-900 dark:hover:text-neutral-100">
              <span className="group-open:hidden">Edit</span>
              <span className="hidden group-open:inline">Close</span>
            </span>
            {!warned && (
              <Link
                href={`/items/${item.id}`}
                className="muted hover:text-stone-900 dark:hover:text-neutral-100"
              >
                Share publicly
              </Link>
            )}
          </summary>

          <form
            action={updateSaveAction.bind(null, save.id)}
            className="mt-3 space-y-2"
          >
            <div className="flex flex-wrap items-start gap-2">
              <select
                name="status"
                defaultValue={save.status}
                aria-label="Status"
                className="input w-auto"
              >
                {SAVE_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {STATUS_LABELS[s]}
                  </option>
                ))}
              </select>
              {projects.length > 0 && (
                <select
                  name="project"
                  defaultValue={save.projectId ?? ""}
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
              <TagInput
                value={save.tags}
                suggestions={tags}
                className="min-w-40 flex-1"
              />
            </div>
            <textarea
              name="note"
              rows={2}
              defaultValue={save.note ?? ""}
              placeholder="Private note, only you can see it"
              className="input"
            />
            <div className="flex justify-end gap-2">
              <button
                type="submit"
                formAction={removeSaveAction.bind(null, save.id)}
                className="px-2 text-red-600 hover:underline"
              >
                Remove
              </button>
              <button type="submit" className="button">
                Update
              </button>
            </div>
          </form>
          {!warned && <ReportButton itemId={item.id} />}
        </details>

        {sync &&
          (save.syncedAt && save.syncedAt >= save.updatedAt ? (
            <span
              className="muted shrink-0 self-start"
              title={`Sent ${save.syncedAt.toLocaleString("en")}`}
            >
              ✓ Synced
            </span>
          ) : (
            <div className="shrink-0 self-start">
              <SyncButton
                action={sendAction.bind(null, save.id)}
                label={save.syncedAt ? "Sync changes" : "Sync"}
              />
            </div>
          ))}
        {ai && !warned && (
          <div className="shrink-0 self-start">
            <SummariseButton
              saveId={save.id}
              label={summary ? "Summarise again" : "Summarise"}
            />
          </div>
        )}
      </div>
    </li>
  );
}

function TopicList({ topics }: { topics: { slug: string; name: string }[] }) {
  if (!topics.length) return null;
  return (
    <p className="mt-1.5 flex flex-wrap gap-1">
      {topics.map((t) => (
        <Link
          key={t.slug}
          href={`/c/${t.slug}`}
          className="pill hover:underline"
        >
          {t.name}
        </Link>
      ))}
    </p>
  );
}
