import Link from "next/link";
import { voteAction } from "@/app/actions";
import type { FeedEntry } from "@/lib/feeds";
import { KIND_LABELS } from "@/lib/labels";

/** A list of public picks, reviews, tips and guides. */
export function Feed({
  entries,
  empty,
  showItem = true,
}: {
  entries: FeedEntry[];
  empty: string;
  showItem?: boolean;
}) {
  if (entries.length === 0) return <p className="muted">{empty}</p>;

  return (
    <ul className="space-y-3">
      {entries.map(
        ({ contribution: c, item, category, author, votes, voted }) => (
          <li key={c.id} className="card">
            <p className="muted">
              <Link href={`/hive/${author.username}`} className="font-medium">
                {author.name}
              </Link>{" "}
              {KIND_LABELS[c.kind]}
              {showItem && (
                <>
                  {" "}
                  <Link href={`/items/${item.id}`} className="font-medium">
                    {item.title}
                  </Link>{" "}
                  · <Link href={`/c/${category.slug}`}>{category.name}</Link>
                </>
              )}
              {c.rating && ` · ${"★".repeat(c.rating)}`}
            </p>
            {c.body && (
              <p className="mt-2 whitespace-pre-line text-sm">{c.body}</p>
            )}
            {c.kind !== "pick" && (
              <form action={voteAction.bind(null, c.id)} className="mt-2">
                <button type="submit" className="muted">
                  {voted ? "✓ Helped you" : "This helped"} · {votes}
                </button>
              </form>
            )}
          </li>
        ),
      )}
    </ul>
  );
}
