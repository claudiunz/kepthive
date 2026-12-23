import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { FullNote } from "@/components/full-note";
import { getUser } from "@/lib/auth";
import { getWaiting } from "@/lib/inbox";
import { activeProjects } from "@/lib/projects";
import { domainOf } from "@/lib/urls";
import { SortButtons } from "../sort-buttons";
import { waited } from "../waited";

export const metadata: Metadata = { title: "Inbox" };

type Props = PageProps<"/library/inbox/[id]">;

async function Waiting({ params }: Pick<Props, "params">) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const user = await getUser();
  if (!user) redirect(`/sign-in?next=/library/inbox/${id}`);
  const [found, projects] = await Promise.all([
    getWaiting(user.id, id),
    activeProjects(user.id),
  ]);
  // Just kept or dismissed: back to what's left.
  if (!found) redirect("/library/inbox");
  const { link, url, title, note, createdAt } = found;

  return (
    <article>
      <Link href="/library/inbox" className="muted hover:underline">
        ← Inbox
      </Link>
      <p className="label mt-6">
        {url ? domainOf(url) : "Note"} · added {waited(createdAt)}
      </p>
      <h1 className="mt-2 break-words text-3xl">
        {title ?? url?.replace("https://", "")}
      </h1>
      <div className="mt-6">
        {note ? (
          <FullNote>{note}</FullNote>
        ) : (
          <p className="muted">No note came with this link.</p>
        )}
      </div>
      <div className="mt-6 flex flex-wrap items-start justify-between gap-4 border-t border-dashed border-rule pt-6">
        <SortButtons id={id} projects={projects} />
        {link && url && (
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
