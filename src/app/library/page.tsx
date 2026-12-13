import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { InstructionsForm } from "@/components/instructions-form";
import { SubmitButton } from "@/components/submit-button";
import { SAVE_STATUSES } from "@/db/schema";
import { aiEnabled } from "@/lib/ai";
import { getUser } from "@/lib/auth";
import { categoryTree } from "@/lib/categories";
import { STATUS_LABELS } from "@/lib/labels";
import { getProject, listProjects } from "@/lib/projects";
import { listSaves } from "@/lib/saves";
import {
  archiveProjectAction,
  deleteProjectAction,
  removeSaveAction,
  saveItemAction,
  summariseAction,
  updateSaveAction,
} from "../actions";
import { ProjectForm } from "./project-form";
import { SaveForm } from "./save-form";

export const metadata: Metadata = { title: "Library" };

type Props = PageProps<"/library">;

function Tab({
  href,
  active,
  children,
}: {
  href: string;
  active: boolean;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      className={active ? "font-semibold" : "muted hover:underline"}
    >
      {children}
    </Link>
  );
}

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
  const [projects, saves, categories] = await Promise.all([
    listProjects(user.id),
    listSaves(user.id, showAll ? undefined : (current?.id ?? null)),
    categoryTree(),
  ]);
  const active = projects.filter((p) => !p.archivedAt);
  const archived = projects.filter((p) => p.archivedAt);
  // A save's own project stays selectable even when it's archived.
  const choicesFor = (projectId: string | null) =>
    projects.filter((p) => !p.archivedAt || p.id === projectId);

  return (
    <>
      <nav className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
        <Tab href="/library" active={!slug}>
          General
        </Tab>
        {active.map((p) => (
          <Tab
            key={p.id}
            href={`/library?project=${p.slug}`}
            active={current?.id === p.id}
          >
            {p.name} <span className="muted">{p.saves}</span>
          </Tab>
        ))}
        <Tab href="/library?project=all" active={showAll}>
          All
        </Tab>
        {archived.length > 0 && (
          <details className="relative">
            <summary className="muted cursor-pointer">Archived</summary>
            <div className="card absolute z-10 mt-1 space-y-1">
              {archived.map((p) => (
                <Link
                  key={p.id}
                  href={`/library?project=${p.slug}`}
                  className="block whitespace-nowrap"
                >
                  {p.name}
                </Link>
              ))}
            </div>
          </details>
        )}
      </nav>

      <details className="mb-4 text-sm">
        <summary className="muted cursor-pointer">New project</summary>
        <ProjectForm />
      </details>

      {current && (
        <header className="mb-4 flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-lg font-medium">
              {current.name}
              {current.archivedAt && <span className="muted"> · archived</span>}
            </h2>
            {current.description && (
              <p className="muted">{current.description}</p>
            )}
          </div>
          <form className="flex gap-3 text-sm">
            <button
              type="submit"
              formAction={archiveProjectAction.bind(
                null,
                current.id,
                !current.archivedAt,
              )}
              className="muted underline"
            >
              {current.archivedAt ? "Unarchive" : "Archive"}
            </button>
            <button
              type="submit"
              formAction={deleteProjectAction.bind(null, current.id)}
              className="muted underline"
              title="Its saves move back to General"
            >
              Delete project
            </button>
          </form>
          {ai && (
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
      )}

      <SaveForm
        projects={choicesFor(current?.id ?? null)}
        projectId={current?.id ?? null}
        categories={categories}
        ai={ai}
      />

      <div className="mt-8">
        {saves.length === 0 ? (
          <p className="muted">
            Nothing saved here yet. Save a post or link above.
          </p>
        ) : (
          <ul className="space-y-3">
            {saves.map(
              ({ save, item, category, project, mentions, summary }) => (
                <li key={save.id} className="card">
                  <Link href={`/items/${item.id}`} className="font-medium">
                    {item.title}
                  </Link>
                  <p className="my-1 text-sm">{item.summary}</p>
                  <p className="muted">
                    {[
                      item.authors.join(", "),
                      item.published?.slice(0, 4),
                      item.publisher ?? item.domain,
                      category.name,
                      showAll && project?.name,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>

                  {summary ? (
                    <details className="mt-2 text-sm">
                      <summary className="muted cursor-pointer">
                        Summary
                      </summary>
                      <p className="mt-1 whitespace-pre-line">{summary}</p>
                      {ai && (
                        <form action={summariseAction.bind(null, save.id)}>
                          <SubmitButton
                            pending="Summarising…"
                            className="muted mt-1 underline"
                          >
                            Summarise again
                          </SubmitButton>
                        </form>
                      )}
                    </details>
                  ) : (
                    ai && (
                      <form
                        action={summariseAction.bind(null, save.id)}
                        className="mt-2 text-sm"
                      >
                        <SubmitButton
                          pending="Summarising…"
                          className="muted underline"
                        >
                          Summarise
                        </SubmitButton>
                      </form>
                    )
                  )}

                  {mentions.length > 0 && (
                    <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                      <span className="muted">About:</span>
                      {mentions.map((m) =>
                        m.saved ? (
                          <Link
                            key={m.id}
                            href={`/items/${m.id}`}
                            className="underline"
                          >
                            {m.title}
                          </Link>
                        ) : (
                          <form
                            key={m.id}
                            action={saveItemAction.bind(
                              null,
                              m.id,
                              save.projectId,
                            )}
                          >
                            <button type="submit" className="underline">
                              + {m.title}
                            </button>
                          </form>
                        ),
                      )}
                    </div>
                  )}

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
                          {choicesFor(save.projectId).map((p) => (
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
                    <textarea
                      name="note"
                      rows={2}
                      defaultValue={save.note ?? ""}
                      placeholder="Private note, only you can see it"
                      className="input"
                    />
                    <div className="flex items-center justify-between">
                      <Link
                        href={`/items/${item.id}`}
                        className="muted underline"
                      >
                        Share publicly
                      </Link>
                      <div className="flex gap-2">
                        <button
                          type="submit"
                          formAction={removeSaveAction.bind(null, save.id)}
                          className="muted px-2"
                        >
                          Remove
                        </button>
                        <button type="submit" className="button">
                          Update
                        </button>
                      </div>
                    </div>
                  </form>
                </li>
              ),
            )}
          </ul>
        )}
      </div>
    </>
  );
}

export default function LibraryPage({ searchParams }: Props) {
  return (
    <>
      <h1 className="mb-4 text-2xl font-semibold">Library</h1>
      <Suspense fallback={<p className="muted">Loading…</p>}>
        <Library searchParams={searchParams} />
      </Suspense>
    </>
  );
}
