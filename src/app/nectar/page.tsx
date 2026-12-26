import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { getUser } from "@/lib/auth";
import { listDrafts } from "@/lib/drafts";
import { activeProjects } from "@/lib/projects";
import { checkLater, hostsOf } from "@/lib/sites";
import { DraftCard } from "./draft-card";
import { DraftForm } from "./draft-form";
import { waited } from "./waited";

export const metadata: Metadata = { title: "Nectar" };

async function Drafts() {
  const user = await getUser();
  if (!user) redirect("/sign-in?next=/nectar");

  const [projects, drafts] = await Promise.all([
    activeProjects(user.id),
    listDrafts(user.id),
  ]);
  checkLater(drafts.flatMap(hostsOf));
  const oldest = drafts.at(-1);

  return (
    <div className="wide mx-auto max-w-4xl">
      <header className="mb-6 border-b-[1.5px] border-ink pb-5">
        <p className="label text-stamp">
          {drafts.length} waiting
          {oldest && ` · oldest added ${waited(oldest.createdAt)}`}
        </p>
        <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
          <h1 className="text-5xl tracking-[-0.03em]">Nectar</h1>
          {drafts.length > 0 && (
            <a
              href="/api/drafts"
              download
              title="Links and full notes in one Markdown file, e.g. for an AI on your computer"
              className="button-outline"
            >
              Download all
            </a>
          )}
        </div>
        <p className="mt-3 max-w-2xl text-ink-2">
          Nectar is your drafts: links and notes you haven't sorted yet. Turn
          one into honey to keep it for the long run, in a jar if you like.
        </p>
        <p className="muted mt-2">
          Until then, nothing is opened or described. Only each site's name is
          checked against a list of dangerous sites.
        </p>
      </header>

      <DraftForm />

      {drafts.length === 0 ? (
        <div className="mt-10 border-[1.5px] border-dashed border-ink-3 p-10 text-center">
          <p className="font-serif text-2xl">Nothing to sort</p>
          <p className="muted mt-1">
            Paste the links from your open tabs above, then close the tabs.
          </p>
        </div>
      ) : (
        <ul className="mt-6 space-y-3">
          {drafts.map((d) => (
            <DraftCard key={d.id} draft={d} projects={projects} />
          ))}
        </ul>
      )}
    </div>
  );
}

export default function DraftsPage() {
  return (
    <Suspense fallback={<p className="muted">Loading…</p>}>
      <Drafts />
    </Suspense>
  );
}
