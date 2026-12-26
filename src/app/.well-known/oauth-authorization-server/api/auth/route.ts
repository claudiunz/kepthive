import { oauthProviderAuthServerMetadata } from "@better-auth/oauth-provider";
import { auth } from "@/lib/auth";
import { canConnect } from "@/lib/oauth";

/** Tells an app which addresses to sign in with. Better Auth writes it. */
export async function GET(request: Request) {
  if (!canConnect())
    return Response.json({ error: "Not found" }, { status: 404 });
  return oauthProviderAuthServerMetadata(auth)(request);
}
