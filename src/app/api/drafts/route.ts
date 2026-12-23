import { getUser } from "@/lib/auth";
import { draftsAsMarkdown } from "@/lib/drafts";

/** The signed-in user's drafts, as a Markdown file to download. */
export async function GET(request: Request) {
  const user = await getUser(request.headers);
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });

  return new Response(await draftsAsMarkdown(user.id), {
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      "Content-Disposition": 'attachment; filename="kepthive-drafts.md"',
      "Cache-Control": "no-store",
    },
  });
}
