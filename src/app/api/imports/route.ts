import { getUser } from "@/lib/auth";
import { importFile, MAX_FILE_BYTES } from "@/lib/imports";
import { UserError } from "@/lib/utils";

/**
 * Imports a file of links into your library: browser bookmarks (HTML), or a
 * Pocket, Raindrop or Karakeep export. Multipart form data with `file`.
 * Returns how many were found, added, already saved, postponed and refused.
 */
export async function POST(request: Request) {
  const user = await getUser(request.headers);
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const form = await request.formData().catch(() => null);
    const file = form?.get("file");
    if (!(file instanceof File) || !file.size)
      throw new UserError("Choose a file to import.");
    if (file.size > MAX_FILE_BYTES)
      throw new UserError("That file is too big. Up to 10 MB.");
    return Response.json(await importFile(user.id, await file.text()));
  } catch (error) {
    if (error instanceof UserError)
      return Response.json({ error: error.message }, { status: error.status });
    throw error;
  }
}
