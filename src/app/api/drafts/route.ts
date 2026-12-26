import { getUser } from "@/lib/auth";
import { listDrafts } from "@/lib/drafts";
import { download, section } from "@/lib/markdown";
import { dangerWarning } from "@/lib/sites";

/** The signed-in user's drafts, as a Markdown file to download. */
export async function GET(request: Request) {
  const user = await getUser(request.headers);
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const drafts = await listDrafts(user.id);
  return download(
    "kepthive-nectar",
    "Kepthive: nectar",
    drafts.map((d) =>
      section(
        d.title ?? d.link ?? "",
        d.createdAt,
        { Warning: d.danger && dangerWarning(d.danger), Link: d.link },
        [d.note],
      ),
    ),
  );
}
