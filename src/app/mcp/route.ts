import { createMcpHandler } from "@modelcontextprotocol/server";
import { mcpServer } from "@/integrations/mcp/server";
import { apiKeyIn } from "@/lib/api-keys";
import { getUser } from "@/lib/auth";

/**
 * The MCP server, for AI assistants. It takes API keys only, never the session
 * cookie, so another website can't use it through your browser.
 */
export async function POST(request: Request) {
  const user =
    apiKeyIn(request.headers) &&
    (await getUser(request.headers, { onlySaves: true }));
  if (!user)
    return Response.json(
      { error: "Send a Kepthive API key as a bearer token." },
      { status: 401, headers: { "WWW-Authenticate": "Bearer" } },
    );

  return createMcpHandler(() => mcpServer(user.id)).fetch(request);
}
