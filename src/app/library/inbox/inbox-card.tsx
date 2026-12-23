import Link from "next/link";
import type { listInbox } from "@/lib/inbox";
import { domainOf } from "@/lib/urls";
import { SortButtons } from "./sort-buttons";
import { waited } from "./waited";

type Waiting = Awaited<ReturnType<typeof listInbox>>[number];

/** One waiting link or note. Its title opens it in full. */
export function InboxCard({
  waiting: { id, url, title, note, createdAt },
  projects,
}: {
  waiting: Waiting;
  projects: { id: string; name: string }[];
}) {
  return (
    <li className="card flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
      <div className="min-w-0 flex-1 basis-64">
        <Link
          href={`/library/inbox/${id}`}
          className="line-clamp-2 break-words font-medium hover:underline"
        >
          {title ?? url?.replace("https://", "")}
        </Link>
        <p className="label mt-1 truncate">
          {url ? domainOf(url) : "Note"} · {waited(createdAt)}
        </p>
        {note && (
          <div className="mt-2 border-l-[3px] border-honey bg-honey-soft px-2 py-1 text-xs italic">
            {/* Clamped inside the padding, or a third line shows in it. */}
            <p className="line-clamp-2 break-words">{note}</p>
          </div>
        )}
      </div>
      <SortButtons id={id} projects={projects} />
    </li>
  );
}
