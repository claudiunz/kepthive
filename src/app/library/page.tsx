import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { CommunityFinds } from "@/components/community-finds";
import { DescribeAgain } from "@/components/describe-again";
import { InstructionsForm } from "@/components/instructions-form";
import { aiEnabled } from "@/lib/ai";
import { getUser } from "@/lib/auth";
import { countInbox } from "@/lib/inbox";
import { listNotes } from "@/lib/notes";
import { getProject, listProjects } from "@/lib/projects";
import { basicItems, listSaves } from "@/lib/saves";
import { getSyncTarget, hubUrl } from "@/lib/sync";
import { archiveProjectAction, deleteProjectAction } from "../actions";
import { NoteCard } from "./note-card";
import { SaveCard } from "./save-card";
import { SaveForm } from "./save-form";
import { Shelves } from "./shelves";

export const metadata: Metadata = { title: "Library" };

type Props = PageProps<"/library">;

async function Library({ searchParams }: Pick<Props, "searchParams">) {
  const user = await getUser();
  if (!user) redirect("/sign-in");

  // No project: the general library. "all": everything. Otherwise a project slug.
  const { project: param } = await searchParams;
  const slug = typeof param === "string" ? param : undefined;
  const showAll = slug === "all";
  const current = slug && !showAll ? await getProject(user.id, slug) : null;
  if (slug && !showAll && !current) notFound();

  const ai = aiEnabled();
  const shelf = showAll ? undefined : (current?.id ?? null);
  const [projects, saves, notes, target, basic, waiting] = await Promise.all([
    listProjects(user.id),
    listSaves(user.id, shelf),
    listNotes(user.id, shelf),
    getSyncTarget(user.id),
    ai ? basicItems(user.id) : [],
    countInbox(user.id),
  ]);
  const kept = [
    ...saves.map((row) => ({ row, createdAt: row.save.createdAt })),
    ...notes.map((row) => ({ note: row, createdAt: row.note.createdAt })),
  ].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  const sync = target !== null;
  const hub = hubUrl();
  // A save's own project stays selectable even when it's archived.
  const choicesFor = (projectId: string | null) =>
    projects.filter((p) => !p.archivedAt || p.id === projectId);
  const title = current?.name ?? (showAll ? "Everything" : "General");

  return (
    <div className="wide grid gap-8 lg:grid-cols-[13rem_1fr]">
      <Shelves
        projects={projects}
        inbox={waiting}
        current={current?.id ?? (showAll ? "all" : "general")}
      />

      <section className="min-w-0">
        <header className="mb-6 flex flex-wrap items-end justify-between gap-2 border-b-[1.5px] border-ink pb-5">
          <div>
            <p className="label text-stamp">
              {current ? "Project" : "Library"} · {kept.length} kept
            </p>
            <h1 className="mt-2 text-5xl tracking-[-0.03em]">
              {title}
              {current?.archivedAt && (
                <span className="muted font-normal"> · archived</span>
              )}
            </h1>
            {current?.description && (
              <p className="muted mt-1">{current.description}</p>
            )}
          </div>
          {current && (
            <form className="flex gap-3 text-sm">
              <button
                type="submit"
                formAction={archiveProjectAction.bind(
                  null,
                  current.id,
                  !current.archivedAt,
                )}
                className="muted hover:text-stone-900 dark:hover:text-neutral-100"
              >
                {current.archivedAt ? "Unarchive" : "Archive"}
              </button>
              <button
                type="submit"
                formAction={deleteProjectAction.bind(null, current.id)}
                className="muted hover:text-red-600"
                title="Its saves move back to General"
              >
                Delete
              </button>
            </form>
          )}
          {current && ai && (
            <details className="w-full text-sm">
              <summary className="muted cursor-pointer">
                Summary instructions for this project
              </summary>
              <div className="mt-2">
                <InstructionsForm
                  key={current.id}
                  projectId={current.id}
                  initial={current.instructions}
                  placeholder="e.g. Focus on the method, sample and findings, and note limitations."
                />
              </div>
            </details>
          )}
        </header>

        <SaveForm
          projects={choicesFor(current?.id ?? null)}
          projectId={current?.id ?? null}
          ai={ai}
        />

        {basic.length > 0 && <DescribeAgain itemIds={basic} />}

        {!showAll && saves.length > 0 && (
          <div className="mt-4">
            <CommunityFinds
              key={current?.id ?? "general"}
              scope={{ projectId: current?.id ?? null }}
              projectId={current?.id ?? null}
              hub={hub && new URL(hub).host}
            />
          </div>
        )}

        {kept.length === 0 ? (
          <div className="mt-10 border-[1.5px] border-dashed border-ink-3 p-10 text-center">
            <p className="font-serif text-2xl">Nothing kept here yet</p>
            <p className="muted mt-1">
              Paste a link above: a post, an article, a paper, a repo or a
              video.
            </p>
          </div>
        ) : (
          <ul className="mt-6 space-y-5">
            {kept.map((entry) =>
              "note" in entry ? (
                <NoteCard
                  key={entry.note.note.id}
                  row={entry.note}
                  showProject={showAll}
                />
              ) : (
                <SaveCard
                  key={entry.row.save.id}
                  row={entry.row}
                  projects={choicesFor(entry.row.save.projectId)}
                  showProject={showAll}
                  ai={ai}
                  sync={sync}
                />
              ),
            )}
          </ul>
        )}
      </section>
    </div>
  );
}

export default function LibraryPage({ searchParams }: Props) {
  return (
    <Suspense fallback={<p className="muted">Loading…</p>}>
      <Library searchParams={searchParams} />
    </Suspense>
  );
}
