import { getUser } from "@/lib/auth";
import { STATUS_LABELS } from "@/lib/labels";
import { listKept } from "@/lib/library";
import { download, section } from "@/lib/markdown";
import { listProjects } from "@/lib/projects";

/**
 * The signed-in user's library, as a Markdown file to download. `?project=`
 * takes a project id or slug, `general` for what's outside projects, or
 * nothing for everything.
 */
export async function GET(request: Request) {
  const user = await getUser(request.headers);
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const wanted = new URL(request.url).searchParams.get("project");
  const general = wanted === "general";
  const project =
    wanted && !general
      ? (await listProjects(user.id)).find(
          (p) => p.id === wanted || p.slug === wanted,
        )
      : undefined;
  if (wanted && !general && !project)
    return Response.json({ error: "Not found" }, { status: 404 });

  const kept = await listKept(user.id, general ? null : project?.id);
  const sections = kept.map((entry) => {
    if ("note" in entry) {
      const { note, project } = entry.note;
      const details = { Project: project?.name };
      return section(note.title, note.createdAt, details, [note.body]);
    }
    const { save, item, topics, project, summary } = entry.row;
    return section(
      item.title,
      save.createdAt,
      {
        Link: item.url,
        "Found at": save.sourceUrl,
        Type: item.type,
        By: item.authors.join(", "),
        Published: item.published,
        Topics: topics.map((t) => t.name).join(", "),
        Tags: save.tags.join(", "),
        Status: STATUS_LABELS[save.status],
        Project: project?.name,
      },
      [
        item.summary,
        save.note && `### My note\n\n${save.note}`,
        summary && `### Summary\n\n${summary}`,
      ],
    );
  });
  const shelf = project?.slug ?? (general ? "general" : "library");
  const title = project?.name ?? (general ? "general library" : "library");
  return download(`kepthive-${shelf}`, `Kepthive: ${title}`, sections);
}
