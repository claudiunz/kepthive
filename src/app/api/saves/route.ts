import { getUser } from "@/lib/auth";
import { createSave, listSaves, parseSaveForm, UserError } from "@/lib/saves";

/** The signed-in user's library. */
export async function GET(request: Request) {
  const user = await getUser(request.headers);
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });

  return Response.json(await listSaves(user.id));
}

/**
 * Save a tool from multipart form data: `url`, `text` and/or `image`.
 * Used by the mobile app and share shortcuts.
 */
export async function POST(request: Request) {
  const user = await getUser(request.headers);
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const input = await parseSaveForm(await request.formData());
    const tool = await createSave(user.id, input);
    return Response.json(tool, { status: 201 });
  } catch (error) {
    if (error instanceof UserError) {
      return Response.json({ error: error.message }, { status: 400 });
    }
    throw error;
  }
}
