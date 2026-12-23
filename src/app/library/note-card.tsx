import Link from "next/link";
import type { listNotes } from "@/lib/notes";

/** One note without a link. Its title opens it in full. */
export function NoteCard({
  row: { note, project },
  showProject,
}: {
  row: Awaited<ReturnType<typeof listNotes>>[number];
  showProject: boolean;
}) {
  return (
    <li className="card">
      <Link
        href={`/library/note/${note.id}`}
        className="break-words font-serif text-[22px] leading-[1.1] hover:underline"
      >
        {note.title}
      </Link>
      <p className="label mt-1.5 truncate">
        {["Note", showProject && project?.name].filter(Boolean).join(" · ")}
      </p>
      <div className="mt-2 border-l-[3px] border-honey bg-honey-soft px-2 py-1 text-xs italic">
        <p className="line-clamp-3 break-words">{note.body}</p>
      </div>
    </li>
  );
}
