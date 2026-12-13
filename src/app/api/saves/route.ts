import { getUser } from "@/lib/auth";
import { getProject, projectIdFor } from "@/lib/projects";
import { createSave, listSaves, parseSaveForm } from "@/lib/saves";
import { UserError } from "@/lib/utils";

/**
 * The signed-in user's library. `?project=` takes a project slug, `general`
 * for saves outside projects, or nothing for everything.
 */
export async function GET(request: Request) {
  const user = await getUser(request.headers);
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const slug = new URL(request.url).searchParams.get("project");
  if (!slug) return Response.json(await listSaves(user.id));
  if (slug === "general") return Response.json(await listSaves(user.id, null));

  const project = await getProject(user.id, slug);
  if (!project) return Response.json({ error: "Not found" }, { status: 404 });
  return Response.json(await listSaves(user.id, project.id));
}

/**
 * Save a link, text or screenshot from multipart form data: `url`, `text`
 * and/or `image`, and optionally a `project` slug or id.
 * Used by the mobile app and share shortcuts.
 */
export async function POST(request: Request) {
  const user = await getUser(request.headers);
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const form = await request.formData();
    const projectId = await projectIdFor(user.id, form.get("project"));
    const item = await createSave(
      user.id,
      await parseSaveForm(form),
      projectId,
    );
    return Response.json(item, { status: 201 });
  } catch (error) {
    if (error instanceof UserError) {
      return Response.json({ error: error.message }, { status: error.status });
    }
    throw error;
  }
}
