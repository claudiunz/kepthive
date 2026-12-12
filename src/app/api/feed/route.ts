import { getUser } from "@/lib/auth";
import { followingFeed } from "@/lib/feeds";

/** What's new from the hives, categories and collections you follow. */
export async function GET(request: Request) {
  const user = await getUser(request.headers);
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });
  return Response.json(await followingFeed(user.id));
}
