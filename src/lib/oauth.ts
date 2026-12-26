import { cimd } from "@better-auth/cimd";
import { fetchClientMetadataResource } from "@better-auth/cimd/node";
import { oauthProvider } from "@better-auth/oauth-provider";
import type { BetterAuthPlugin } from "better-auth";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { and, gt, isNull } from "drizzle-orm";
import { db } from "@/db";
import { oauthClient, oauthResource } from "@/db/schema";
import { hash } from "./api-keys";
import {
  isConnected,
  keepRefreshToken,
  REFRESH_PREFIX,
  TOKEN_PREFIX,
  tidyAssistants,
} from "./assistants";
import { isLocal } from "./hub";
import { publicUrl } from "./public-url";

// "Connect to Kepthive": how an assistant such as ChatGPT gets into someone's
// library without a key. Better Auth's OAuth provider does the protocol. This
// sets it up for one purpose, the MCP server, and closes the rest. The page
// where people approve it is in connect.ts.

/** What an app asks for. How much it gets is the person's choice, not its own. */
const LIBRARY = "library";
/** So it can stay connected for longer than an hour. */
const STAY = "offline_access";
export const SCOPES = [LIBRARY, STAY];

/** Apps that can introduce themselves in an hour, over all networks. */
const MAX_NEW_APPS = 100;

const site = () => process.env.BETTER_AUTH_URL;

/**
 * Whether assistants can sign in here. OAuth needs https, except on your own
 * computer. Without it, API keys still work.
 */
export const canConnect = () =>
  isLocal() || Boolean(site()?.startsWith("https://"));

/** The MCP server's address, which is also what tokens are for. */
export const mcpAddress = () => new URL("/mcp", site()).href;

/** Where an app reads how to sign in to the MCP server (RFC 9728). */
export const resourceMetadataAddress = () =>
  new URL("/.well-known/oauth-protected-resource/mcp", site()).href;

export const resourceMetadata = () => ({
  resource: mcpAddress(),
  resource_name: "Kepthive",
  authorization_servers: [new URL("/api/auth", site()).href],
  bearer_methods_supported: ["header"],
  scopes_supported: SCOPES,
});

/**
 * Reads the public page where an app describes itself. Its address comes from
 * whoever asks, so it must never reach a private network: Workers can't, and
 * elsewhere Better Auth checks the address it connects to.
 */
const readAppDetails: typeof fetchClientMetadataResource = (input, init) => {
  const url = publicUrl(new URL(input instanceof Request ? input.url : input));
  const headers = new Headers(init?.headers);
  headers.set("user-agent", "Kepthive/1.0");
  const options = { ...init, headers, redirect: "manual" as const };
  return navigator.userAgent === "Cloudflare-Workers"
    ? fetch(url, options)
    : fetchClientMetadataResource(url, options);
};

/** What's reachable from outside. Everything else is only for our own pages. */
const OPEN = new Set([
  "/oauth2/authorize",
  "/oauth2/token",
  "/oauth2/register",
  "/oauth2/revoke",
  "/oauth2/introspect",
]);

/** Closes what isn't needed, and prepares the database for what is. */
const guard = {
  id: "kepthive-connect",
  hooks: {
    before: [
      {
        matcher: ({ path }) => path?.startsWith("/oauth2/") ?? false,
        handler: createAuthMiddleware(async (ctx) => {
          // Our own calls have no request.
          if (!ctx.request) return;
          if (!OPEN.has(ctx.path)) throw new APIError("NOT_FOUND");
          if (ctx.path === "/oauth2/authorize") await addResource();
          if (ctx.path === "/oauth2/register") await limitNewApps();
        }),
      },
    ],
    after: [
      {
        // Better Auth gives a new refresh token each time. Gemini keeps using
        // its first one, which would look stolen and disconnect it. See
        // https://developers.google.com/connected-apps/mcp/oauth
        matcher: ({ path, body }) =>
          path === "/oauth2/token" && body?.grant_type === "refresh_token",
        handler: createAuthMiddleware(async (ctx) => {
          const used = ctx.body.refresh_token;
          const tokens = ctx.context.returned as { refresh_token?: string };
          if (
            tokens?.refresh_token &&
            (await keepRefreshToken(used, tokens.refresh_token))
          )
            return ctx.json({ ...tokens, refresh_token: used });
        }),
      },
    ],
  },
} satisfies BetterAuthPlugin;

/**
 * Better Auth can add this itself, but does so as it starts. On Workers, if the
 * request that started it were cut short, all later ones would wait forever.
 */
async function addResource() {
  await db
    .insert(oauthResource)
    .values({
      id: crypto.randomUUID(),
      identifier: mcpAddress(),
      name: "Kepthive",
    })
    .onConflictDoNothing();
}

/** Anyone can add an app without signing in, so there's a limit to how many. */
async function limitNewApps() {
  await tidyAssistants();
  const recent = await db.$count(
    oauthClient,
    and(
      isNull(oauthClient.clientDiscoveryId),
      gt(oauthClient.createdAt, new Date(Date.now() - 60 * 60 * 1000)),
    ),
  );
  if (recent >= MAX_NEW_APPS)
    throw new APIError("TOO_MANY_REQUESTS", {
      error: "temporarily_unavailable",
      error_description: "Too many new apps. Try again in an hour.",
    });
}

/** Better Auth's plugins for the sign-in, or none where it can't work. */
export const connectPlugins = () =>
  canConnect()
    ? [
        guard,
        oauthProvider({
          loginPage: "/connect/sign-in",
          consentPage: "/connect",
          scopes: SCOPES,
          grantTypes: ["authorization_code", "refresh_token"],
          // There's one resource, so every app may ask for it.
          enforcePerClientResources: false,
          // Tokens are looked up on each request, so there's nothing to sign,
          // and disconnecting works at once.
          disableJwtPlugin: true,
          storeTokens: { hash },
          prefix: {
            opaqueAccessToken: TOKEN_PREFIX,
            refreshToken: REFRESH_PREFIX,
          },
          // The MCP server takes plain bearer tokens only.
          dpop: { signingAlgorithms: [] },
          // Assistants sometimes ask for a new token twice at once. Without
          // this, the second would look like a stolen one and disconnect them.
          refreshTokenReuseInterval: 30,
          assertionClockTolerance: 30,
          // For apps without a page that describes them. ChatGPT and Claude
          // have one (see cimd below).
          allowDynamicClientRegistration: true,
          allowUnauthenticatedClientRegistration: true,
          clientRegistrationDefaultApplicationType: "infer",
          // Signed-in people have no use for managing apps through the API.
          clientPrivileges: () => false,
          resourcePrivileges: () => false,
          // All of an assistant's users come from its own few addresses.
          rateLimit: {
            token: { window: 60, max: 600 },
            register: { window: 60, max: 30 },
          },
          // A code from before it was disconnected must not bring it back.
          customTokenResponseFields: async ({ user, verificationValue }) => {
            const clientId = verificationValue?.query.client_id;
            if (clientId && !(user && (await isConnected(user.id, clientId))))
              throw new APIError("BAD_REQUEST", {
                error: "invalid_grant",
                error_description: "This assistant was disconnected.",
              });
            return {};
          },
        }),
        cimd({
          fetchClientMetadataResource: readAppDetails,
          metadataStaleIfError: "24h",
        }),
      ]
    : [];
