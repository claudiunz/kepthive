import Link from "next/link";
import {
  DangerNotice,
  RefusedNotice,
  ReportedNotice,
} from "@/components/danger-notice";
import { EditSave } from "@/components/edit-save";
import { Markdown } from "@/components/markdown";
import { MentionPills } from "@/components/mention-pills";
import { PillRow, PillRows } from "@/components/pill-rows";
import { ReportButton } from "@/components/report-button";
import { SummariseButton } from "@/components/summarise-button";
import { SyncButton } from "@/components/sync-button";
import { Thumb } from "@/components/thumb";
import { STATUS_LABELS } from "@/lib/labels";
import type { listSaves } from "@/lib/saves";
import { removeSaveAction, sendAction } from "../actions";

// Statuses are rubber stamps: red for kept, moss for done, faded for the rest.
const STAMP_STYLES: Record<Row["save"]["status"], string> = {
  kept: "",
  done: "rotate-3 border-moss text-moss",
  later: "-rotate-2 border-ink-3 text-ink-3",
  dropped: "rotate-2 border-ink-3 text-ink-3",
};

type Row = Awaited<ReturnType<typeof listSaves>>[number];
type Project = { id: string; name: string };

/** One save: a calm card to read, with its edit form one click away. */
export function SaveCard({
  row: {
    save,
    item,
    topics,
    project,
    mentions,
    summary,
    danger,
    refused,
    reported,
  },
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
  // Something's wrong with it, so it can't be shared.
  const warned = danger !== null || refused !== null || reported !== null;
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
          {danger && <DangerNotice host={danger} />}
          {!danger && refused && <RefusedNotice why={refused} />}
          {!danger && !refused && reported && (
            <ReportedNotice itemId={item.id} reason={reported} />
          )}
        </div>
      )}
      <div className="flex gap-4">
        <Thumb imageUrl={warned ? null : item.imageUrl} domain={item.domain} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-col-reverse items-start gap-3 sm:flex-row sm:justify-between">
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

      <PillRows>
        <PillRow label="Cells">
          {topics.map((t) => (
            <Link key={t.slug} href={`/c/${t.slug}`} className="pill">
              {t.name}
            </Link>
          ))}
        </PillRow>
        {mentions.length > 0 && (
          <PillRow label="Other mentions">
            <MentionPills mentions={mentions} projectId={save.projectId} />
          </PillRow>
        )}
      </PillRows>

      {summary && (
        <details className="mt-3 text-sm">
          <summary className="muted cursor-pointer">Summary</summary>
          <div className="mt-2 text-stone-700 dark:text-neutral-300">
            <Markdown>{summary}</Markdown>
          </div>
        </details>
      )}

      <div className="mt-3 flex flex-wrap items-center justify-end gap-x-4 gap-y-3 border-t border-dashed border-rule pt-3 text-sm">
        <details className="group flex-1 max-sm:open:basis-full">
          <summary className="flex min-h-7 cursor-pointer list-none items-center gap-4">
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

          <div className="mt-3">
            <EditSave save={save} projects={projects} tags={tags}>
              <button
                type="submit"
                formAction={removeSaveAction.bind(null, save.id)}
                className="px-2 text-red-600 hover:underline"
              >
                Remove
              </button>
            </EditSave>
          </div>
          {!warned && <ReportButton itemId={item.id} />}
        </details>

        {sync &&
          (save.syncedAt && save.syncedAt >= save.updatedAt ? (
            <span
              className="muted flex min-h-7 shrink-0 items-center self-start"
              title={`Sent ${save.syncedAt.toLocaleString("en")}`}
            >
              ✓ Synced
            </span>
          ) : (
            <div className="flex min-h-7 shrink-0 items-center self-start">
              <SyncButton
                action={sendAction.bind(null, save.id)}
                label={save.syncedAt ? "Sync changes" : "Sync"}
              />
            </div>
          ))}
        {ai && !warned && (
          <div className="shrink-0 self-start">
            <SummariseButton
              small
              saveId={save.id}
              label={summary ? "Summarise again" : "Summarise"}
            />
          </div>
        )}
      </div>
    </li>
  );
}
