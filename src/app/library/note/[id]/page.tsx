import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { FullNote } from "@/components/full-note";
import { getUser } from "@/lib/auth";
import { getNote } from "@/lib/notes";
import { listProjects } from "@/lib/projects";
import { NoteForm } from "./note-form";

export const metadata: Metadata = { title: "Note" };

type Props = PageProps<"/library/note/[id]">;

async function Note({ params }: Pick<Props, "params">) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const user = await getUser();
  if (!user) redirect(`/sign-in?next=/library/note/${id}`);
  const [found, projects] = await Promise.all([
    getNote(user.id, id),
    listProjects(user.id),
  ]);
  if (!found) notFound();
  const { note } = found;
  const current = projects.find((p) => p.id === note.projectId);

  return (
    <article>
      <Link
        href={current ? `/library?project=${current.slug}` : "/library"}
        className="muted hover:underline"
      >
        ← {current?.name ?? "General"}
      </Link>
      <p className="label mt-6">
        Note ·{" "}
        {note.createdAt.toLocaleDateString("en", { dateStyle: "medium" })}
      </p>
      <h1 className="mt-2 break-words text-3xl">{note.title}</h1>
      <div className="mt-6">
        <FullNote>{note.body}</FullNote>
        <p className="muted mt-1">Only you can see it.</p>
      </div>
      <details className="mt-6 border-t border-dashed border-rule pt-3 text-sm">
        <summary className="muted cursor-pointer">Edit</summary>
        <NoteForm
          note={note}
          // Its own project stays selectable even when it's archived.
          projects={projects.filter(
            (p) => !p.archivedAt || p.id === note.projectId,
          )}
        />
      </details>
    </article>
  );
}

export default function NotePage({ params }: Props) {
  return (
    <Suspense fallback={<p className="muted">Loading…</p>}>
      <Note params={params} />
    </Suspense>
  );
}
