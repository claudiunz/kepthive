import Link from "next/link";
import { Markdown } from "@/components/markdown";
import { SubmitButton } from "@/components/submit-button";
import { SyncButton } from "@/components/sync-button";
import { Thumb } from "@/components/thumb";
import { type CategoryTree, TopicPicker } from "@/components/topic-picker";
import { SAVE_STATUSES } from "@/db/schema";
import { STATUS_LABELS } from "@/lib/labels";
import type { listSaves } from "@/lib/saves";
import {
  removeSaveAction,
  saveItemAction,
  summariseAction,
  updateSaveAction,
} from "../actions";

type Row = Awaited<ReturnType<typeof listSaves>>[number];
type Project = { id: string; name: string };

/** One save: a calm card to read, with its edit form one click away. */
export function SaveCard({
  row: { save, item, topics, project, mentions, summary },
  projects,
  categories,
  showProject,
  ai,
  sync,
}: {
  row: Row;
  // The projects this save can move to.
  projects: Project[];
  categories: CategoryTree;
  showProject: boolean;
  ai: boolean;
  // Whether you've connected to the hub to sync saves to.
  sync: boolean;
}) {
  const meta = [
    item.authors.join(", "),
    item.published?.slice(0, 4),
    item.publisher ?? item.domain,
    showProject && project?.name,
  ].filter(Boolean);
  // The topics you chose, or else the item's own.
  const yours = save.topics.length
    ? save.topics.map(
        (slug) =>
          topics.find((t) => t.slug === slug) ?? {
            slug,
            name: nameOf(categories, slug),
          },
      )
    : null;

  return (
    <li className="card">
      <div className="flex gap-4">
        <Thumb imageUrl={item.imageUrl} domain={item.domain} />
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-3">
            <Link
              href={`/items/${item.id}`}
              className="font-medium leading-snug hover:underline"
            >
              {item.title}
            </Link>
            <span
              className={`pill shrink-0 ${save.status === "kept" ? "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300" : ""}`}
            >
              {STATUS_LABELS[save.status]}
            </span>
          </div>
          <p className="mt-1 line-clamp-2 text-sm text-stone-600 dark:text-neutral-300">
            {item.summary}
          </p>
          <p className="muted mt-1 truncate text-xs">{meta.join(" · ")}</p>
          <TopicList topics={yours ?? topics} />
          {(save.tags.length > 0 || save.note) && (
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              {save.tags.map((t) => (
                <span key={t} className="pill">
                  #{t}
                </span>
              ))}
              {save.note && (
                <span className="muted truncate text-xs italic">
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

      <div className="mt-3 flex items-center gap-4 border-t border-stone-100 pt-3 text-sm dark:border-neutral-800">
        <details className="group w-full">
          <summary className="flex cursor-pointer list-none items-center gap-4">
            <span className="muted hover:text-stone-900 dark:hover:text-neutral-100">
              <span className="group-open:hidden">Edit</span>
              <span className="hidden group-open:inline">Close</span>
            </span>
            <Link
              href={`/items/${item.id}`}
              className="muted hover:text-stone-900 dark:hover:text-neutral-100"
            >
              Share publicly
            </Link>
          </summary>

          <form
            action={updateSaveAction.bind(null, save.id)}
            className="mt-3 space-y-2"
          >
            <div className="flex flex-wrap gap-2">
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
              <input
                name="tags"
                defaultValue={save.tags.join(", ")}
                placeholder="Tags, comma separated"
                aria-label="Tags"
                className="input min-w-40 flex-1"
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <TopicPicker
                categories={categories}
                value={save.topics}
                empty="Topic: as found"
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
                saveId={save.id}
                label={save.syncedAt ? "Sync changes" : "Sync"}
              />
            </div>
          ))}
        {ai && (
          <form
            action={summariseAction.bind(null, save.id)}
            className="shrink-0 self-start"
          >
            <SubmitButton
              pending="Summarising…"
              className="muted hover:text-stone-900 dark:hover:text-neutral-100"
            >
              {summary ? "Summarise again" : "Summarise"}
            </SubmitButton>
          </form>
        )}
      </div>
    </li>
  );
}

function nameOf(categories: CategoryTree, slug: string) {
  for (const c of categories) {
    if (c.slug === slug) return c.name;
    const child = c.children.find((x) => x.slug === slug);
    if (child) return child.name;
  }
  return slug;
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
