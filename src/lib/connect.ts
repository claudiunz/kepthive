import { verifyOAuthQueryParams } from "@better-auth/oauth-provider";
import { and, eq } from "drizzle-orm";
import { headers } from "next/headers";
import { db } from "@/db";
import { oauthClient, oauthConsent } from "@/db/schema";
import { appName, appPlace } from "./apps";
import { connectAssistant, tidyAssistants } from "./assistants";
import { auth } from "./auth";
import { requireConfirmed } from "./email-confirmation";
import { canConnect } from "./oauth";
import { checkPassword } from "./profile";
import { UserError } from "./utils";

// The page where someone approves an assistant that wants to connect. Better
// Auth sends them there with the app's request in the address, signed, after
// checking that the app may ask for it. Allow and Cancel hand it back.

/** Right after signing in, there's no need to ask for the password again. */
const JUST_SIGNED_IN = 10 * 60 * 1000;

const EXPIRED =
  "This took too long. Go back to the app and connect it from there again.";

/** The app that sent a request, or null if it's expired or was tampered with. */
export async function readRequest(query: string) {
  if (!canConnect()) return null;
  const { secret } = await auth.$context;
  if (!(await verifyOAuthQueryParams(query, secret))) return null;
  const request = new URLSearchParams(query);
  const clientId = request.get("client_id") ?? "";
  const [client] = await db
    .select({ name: oauthClient.name })
    .from(oauthClient)
    .where(eq(oauthClient.clientId, clientId));
  if (!client) return null;
  // Better Auth checked that this is one of the app's own addresses.
  const redirectUri = request.get("redirect_uri") ?? "";
  return {
    clientId,
    redirectUri,
    name: appName(client.name),
    place: appPlace(redirectUri),
  };
}

/** Who's signed in, and whether they must type their password to connect. */
export async function connectingUser() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return null;
  const age = Date.now() - new Date(session.session.createdAt).getTime();
  return { user: session.user, needsPassword: age > JUST_SIGNED_IN };
}

/** Better Auth's answer to the app: the address to send the person to. */
async function answer(query: string, accept: boolean) {
  const { url } = await auth.api.oauth2Consent({
    body: { accept, oauth_query: query },
    // A copy, as Better Auth changes them.
    headers: new Headers(await headers()),
  });
  return url;
}

/** Turns the app away. Returns the address to send the person to. */
export async function decline(query: string) {
  if (!(await readRequest(query))) throw new UserError(EXPIRED);
  return answer(query, false);
}

/**
 * Connects the app with what the person chose, whatever it asked for. Like an
 * API key, it stays after they sign out, so it needs the password too.
 */
export async function approve(
  query: string,
  choice: { access: unknown; notes: boolean; password: unknown },
) {
  const [request, signedIn] = await Promise.all([
    readRequest(query),
    connectingUser(),
  ]);
  if (!request || !signedIn) throw new UserError(EXPIRED);
  const { access, notes, password } = choice;
  if (access !== "save" && access !== "read")
    throw new UserError("Choose what it can do.");
  await requireConfirmed(signedIn.user.id);
  if (signedIn.needsPassword) await checkPassword(password);

  await tidyAssistants();
  const { user } = signedIn;
  const url = await answer(query, true);
  // Not kept, or next time the app would get in without asking. Anything on a
  // computer can call itself Claude Code, for one.
  await db
    .delete(oauthConsent)
    .where(
      and(
        eq(oauthConsent.userId, user.id),
        eq(oauthConsent.clientId, request.clientId),
      ),
    );
  // Without a code, it isn't done: the app wants them to sign in again, say.
  if (new URL(url, process.env.BETTER_AUTH_URL).searchParams.has("code"))
    await connectAssistant(user.id, request.clientId, {
      access: access === "read" && notes ? "read_notes" : access,
      redirectUri: request.redirectUri,
    });
  return url;
}
