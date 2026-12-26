import { canConnect, resourceMetadata } from "@/lib/oauth";

/**
 * Tells an app how to sign in to the MCP server. Its own address ends in /mcp;
 * some apps ask without it.
 */
export async function GET(
  _: Request,
  { params }: { params: Promise<{ path?: string[] }> },
) {
  const { path = ["mcp"] } = await params;
  if (!canConnect() || path.join("/") !== "mcp")
    return Response.json({ error: "Not found" }, { status: 404 });
  return Response.json(resourceMetadata());
}
