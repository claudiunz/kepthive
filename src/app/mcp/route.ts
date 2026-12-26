import { createMcpHandler } from "@modelcontextprotocol/server";
import { mcpServer } from "@/integrations/mcp/server";
import { bearerIn } from "@/lib/api-keys";
import { accountFor } from "@/lib/auth";
import { canConnect, resourceMetadataAddress, SCOPES } from "@/lib/oauth";

/** Tells an app that it must sign in, and where to read how. */
function challenge(sentToken: boolean) {
  if (!canConnect()) return "Bearer";
  return [
    `Bearer resource_metadata="${resourceMetadataAddress()}"`,
    `scope="${SCOPES.join(" ")}"`,
    ...(sentToken ? ['error="invalid_token"'] : []),
  ].join(", ");
}

/**
 * The MCP server, for AI assistants. It takes API keys and the tokens of
 * assistants that signed in, never the session cookie, so another website can't
 * use it through your browser.
 */
export async function POST(request: Request) {
  const token = bearerIn(request.headers);
  const account = token && (await accountFor(token));
  if (!account)
    return Response.json(
      { error: "Sign in, or send a Kepthive API key as a bearer token." },
      {
        status: 401,
        headers: { "WWW-Authenticate": challenge(Boolean(token)) },
      },
    );

  return createMcpHandler(() =>
    mcpServer(account.user.id, account.access),
  ).fetch(request);
}
