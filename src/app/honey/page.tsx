import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { CommunityFinds } from "@/components/community-finds";
import { DescribeAgain } from "@/components/describe-again";
import { InstructionsForm } from "@/components/instructions-form";
import { aiEnabled } from "@/lib/ai";
import { aiStanding, isFree, isUsedUp, refusal } from "@/lib/ai-balance";
import { getUser } from "@/lib/auth";
import { listKept } from "@/lib/library";
import { getProject, listProjects } from "@/lib/projects";
import { basicItems, listTags } from "@/lib/saves";
import { checkLater, hostsOf } from "@/lib/sites";
import { getSyncTarget, hubUrl } from "@/lib/sync";
import { archiveProjectAction, deleteProjectAction } from "../actions";
import { NoteCard } from "./note-card";
import { ProjectNav } from "./project-nav";
import { SaveCard } from "./save-card";
import { SaveForm } from "./save-form";

export const metadata: Metadata = { title: "Honey" };

type Props = PageProps<"/honey">;

async function Library({ searchParams }: Pick<Props, "searchParams">) {
  const user = await getUser();
  if (!user) redirect("/sign-in");

  // No project: the general library. "all": everything. Otherwise a project slug.
  // Links from before projects were called jars say ?project=.
  const { project, jar = project } = await searchParams;
  const slug = typeof jar === "string" ? jar : undefined;
  const showAll = slug === "all";
  const current = slug && !showAll ? await getProject(user.id, slug) : null;
  if (slug && !showAll && !current) notFound();

  const standing = await aiStanding(user.id);
  const refused = aiEnabled() ? refusal(standing) : null;
  const ai = aiEnabled() && !refused;
  const [projects, kept, tags, target, basic] = await Promise.all([
    listProjects(user.id),
    listKept(user.id, showAll ? undefined : (current?.id ?? null)),
    listTags(user.id),
    getSyncTarget(user.id),
    ai ? basicItems(user.id) : [],
  ]);
  checkLater(
    kept.flatMap((entry) => ("row" in entry ? hostsOf(entry.row.item) : [])),
  );
  const sync = target !== null;
  const hub = hubUrl();
  // A save's own project stays selectable even when it's archived.
  const choicesFor = (projectId: string | null) =>
    projects.filter((p) => !p.archivedAt || p.id === projectId);
  const title = current?.name ?? (showAll ? "Everything" : "General");

  return (
    <div className="wide grid gap-8 lg:grid-cols-[13rem_1fr]">
      <ProjectNav
        projects={projects}
        current={current?.id ?? (showAll ? "all" : "general")}
      />

      <section className="min-w-0">
        <header className="mb-6 flex flex-wrap items-end justify-between gap-2 border-b-[1.5px] border-ink pb-5">
          <div>
            <p className="label text-stamp">
              {current ? "Jar" : "Honey"} · {kept.length} saved
            </p>
            <h1 className="mt-2 text-5xl tracking-[-0.03em]">
              {title}
              {current?.archivedAt && (
                <span className="muted font-normal"> · archived</span>
              )}
            </h1>
            {!current && (
              <p className="muted mt-1">
                Honey is what you save. Only you see it, until you share some.{" "}
                Jars keep it apart by subject, trip or project.
              </p>
            )}
            {current?.description && (
              <p className="muted mt-1">{current.description}</p>
            )}
          </div>
          <div className="flex items-center gap-4">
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
            {kept.length > 0 && (
              <a
                href={
                  showAll
                    ? "/api/library"
                    : `/api/library?project=${current?.id ?? "general"}`
                }
                download
                title="Links, notes and summaries in one Markdown file, e.g. for an AI on your computer"
                className="button-outline"
              >
                {showAll ? "Download all" : "Download"}
              </a>
            )}
          </div>
          {current && ai && (
            <details className="w-full text-sm">
              <summary className="muted cursor-pointer">
                Summary instructions for this jar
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
          tags={tags}
          ai={ai}
        />

        {refused && isFree(standing) && (
          <p className="muted mt-2">
            Links are filled in from their page. For AI,{" "}
            <Link href="/settings#assistants" className="underline">
              connect your own assistant
            </Link>
            .
          </p>
        )}
        {/* Whoever turned the AI off knows why. */}
        {refused && isUsedUp(standing) && !standing.off && (
          <p className="card mt-4 text-sm">
            {refused} You can still save: links are filled in from their page.
          </p>
        )}

        {basic.length > 0 && <DescribeAgain itemIds={basic} />}

        {!showAll && kept.some((entry) => "row" in entry) && (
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
            <p className="font-serif text-2xl">Nothing saved here yet</p>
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
                  tags={tags}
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
