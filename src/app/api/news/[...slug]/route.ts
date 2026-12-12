import { getCategory } from "@/lib/categories";
import { categoryFeed } from "@/lib/feeds";

/** Public news for a category: /api/news/tech/ai-tools */
export async function GET(
  _: Request,
  { params }: RouteContext<"/api/news/[...slug]">,
) {
  const found = await getCategory((await params).slug.join("/"));
  if (!found) return Response.json({ error: "Not found" }, { status: 404 });
  return Response.json(await categoryFeed(found.id));
}
