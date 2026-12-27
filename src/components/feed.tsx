import Link from "next/link";
import { deleteContributionAction, voteAction } from "@/app/actions";
import type { FeedEntry } from "@/lib/feeds";
import { KIND_LABELS } from "@/lib/labels";
import { checkLater } from "@/lib/sites";
import { Thumb } from "./thumb";

/** A list of public picks, reviews, tips and guides. */
export function Feed({
  entries,
  empty,
  showItem = true,
  viewerId,
}: {
  entries: FeedEntry[];
  empty: string;
  showItem?: boolean;
  // The signed-in user, who can delete their own shares.
  viewerId?: string;
}) {
  if (entries.length === 0)
    return (
      empty && (
        <p className="muted border-[1.5px] border-dashed border-ink-3 p-8 text-center">
          {empty}
        </p>
      )
    );

  checkLater(entries.map((entry) => entry.item.domain));

  return (
    <ul className="space-y-3">
      {entries.map(
        ({ contribution: c, item, category, author, votes, voted }) => (
          <li key={c.id} className="card">
            <p className="muted">
              <Link
                href={`/hive/${author.username}`}
                className="font-medium text-stone-900 hover:underline dark:text-neutral-100"
              >
                {author.name}
              </Link>{" "}
              {/* Anyone can use any name. This only one person has. */}@
              {author.username} {KIND_LABELS[c.kind]}
              {c.rating && (
                <span className="text-honey"> {"★".repeat(c.rating)}</span>
              )}
            </p>

            {showItem && (
              <Link
                href={`/items/${item.id}`}
                className="mt-3 flex gap-4 border border-rule bg-paper p-3 transition-colors hover:border-ink"
              >
                <Thumb imageUrl={item.imageUrl} domain={item.domain} />
                <div className="min-w-0">
                  <p className="font-serif text-xl leading-[1.1]">
                    {item.title}
                  </p>
                  <p className="mt-1 line-clamp-2 text-sm text-stone-600 dark:text-neutral-300">
                    {item.summary}
                  </p>
                  <p className="muted mt-1 text-xs">
                    {category.name} · {item.domain}
                  </p>
                </div>
              </Link>
            )}

            {c.body && (
              <p className="mt-3 whitespace-pre-line text-sm">{c.body}</p>
            )}
            {c.userId === viewerId && (
              <form
                action={deleteContributionAction.bind(null, c.id)}
                className="mt-3"
              >
                <button type="submit" className="muted hover:text-red-600">
                  Delete
                </button>
              </form>
            )}
            {c.kind !== "pick" && c.userId !== viewerId && (
              <form action={voteAction.bind(null, c.id)} className="mt-3">
                <button
                  type="submit"
                  className={`pill ${voted ? "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300" : "hover:bg-stone-200 dark:hover:bg-neutral-700"}`}
                >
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
