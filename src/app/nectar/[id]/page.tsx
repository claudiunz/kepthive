import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { DangerNotice } from "@/components/danger-notice";
import { FullNote } from "@/components/full-note";
import { getUser } from "@/lib/auth";
import { getDraft } from "@/lib/drafts";
import { activeProjects } from "@/lib/projects";
import { domainOf } from "@/lib/urls";
import { SortButtons } from "../sort-buttons";
import { waited } from "../waited";

export const metadata: Metadata = { title: "Nectar" };

type Props = PageProps<"/nectar/[id]">;

async function Waiting({ params }: Pick<Props, "params">) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const user = await getUser();
  if (!user) redirect(`/sign-in?next=/nectar/${id}`);
  const [found, projects] = await Promise.all([
    getDraft(user.id, id),
    activeProjects(user.id),
  ]);
  // Just kept or dismissed: back to what's left.
  if (!found) redirect("/nectar");
  const { link, url, title, note, createdAt, danger } = found;

  return (
    <article>
      <Link href="/nectar" className="muted hover:underline">
        ← Nectar
      </Link>
      <p className="label mt-6">
        {url ? domainOf(url) : "Note"} · added {waited(createdAt)}
      </p>
      <h1 className="mt-2 break-words text-3xl">
        {title ?? url?.replace("https://", "")}
      </h1>
      {danger && (
        <div className="mt-4">
          <DangerNotice host={danger} />
        </div>
      )}
      <div className="mt-6">
        {note ? (
          <FullNote>{note}</FullNote>
        ) : (
          <p className="muted">No note came with this link.</p>
        )}
      </div>
      <div className="mt-6 flex flex-wrap items-start justify-between gap-4 border-t border-dashed border-rule pt-6">
        <SortButtons id={id} dangerous={!!danger} projects={projects} />
        {link && url && !danger && (
          <a
            href={link}
            target="_blank"
            rel="noreferrer"
            className="button-outline"
          >
            Open {domainOf(url)} ↗
          </a>
        )}
      </div>
    </article>
  );
}

export default function WaitingPage({ params }: Props) {
  return (
    <Suspense fallback={<p className="muted">Loading…</p>}>
      <Waiting params={params} />
    </Suspense>
  );
}
