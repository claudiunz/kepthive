import { getUser } from "@/lib/auth";
import { describeSome } from "@/lib/describing";

/**
 * Describes a few links in your library still waiting for a description,
 * e.g. after an import. Call again while `left` is above 0 and not `limited`.
 */
export async function POST(request: Request) {
  const user = await getUser(request.headers);
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });
  return Response.json(await describeSome(user.id));
}
