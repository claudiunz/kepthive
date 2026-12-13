import { getUser } from "@/lib/auth";
import { deleteContribution } from "@/lib/contributions";

/** Deletes one of your contributions, e.g. from your self-hosted instance. */
export async function DELETE(
  request: Request,
  { params }: RouteContext<"/api/contributions/[id]">,
) {
  const user = await getUser(request.headers);
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id))
    return Response.json({ error: "Not found" }, { status: 404 });
  await deleteContribution(user.id, id);
  return new Response(null, { status: 204 });
}
