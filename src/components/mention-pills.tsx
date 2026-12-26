import Link from "next/link";
import { saveItemAction } from "@/app/actions";

/**
 * What something you saved mentions: a link to the ones you saved too, and a
 * button to save the others. Those may have no page you can open yet.
 */
export function MentionPills({
  mentions,
  projectId,
}: {
  mentions: { id: string; title: string; saved: boolean }[];
  // The project to save them in: the one it's in.
  projectId: string | null;
}) {
  return mentions.map((m) =>
    m.saved ? (
      <Link key={m.id} href={`/items/${m.id}`} className="pill">
        {m.title}
      </Link>
    ) : (
      <form key={m.id} action={saveItemAction.bind(null, m.id, projectId)}>
        <button
          type="submit"
          className="pill hover:bg-amber-100 dark:hover:bg-amber-500/15"
          title="Add to your honey"
        >
          + {m.title}
        </button>
      </form>
    ),
  );
}
