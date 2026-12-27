import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { db } from "@/db";
import {
  assistant,
  oauthAccessToken,
  oauthClient,
  oauthConsent,
  oauthRefreshToken,
  project,
  session,
  user,
} from "@/db/schema";

// An assistant that connects by signing in, and the ways someone could try to
// get into Ana's library through it. Ben has an account of his own.

// The cookies of the browser that's asking.
const browser = vi.hoisted(() => ({ cookies: new Map<string, string>() }));
// The pages where apps describe themselves, by address.
const appPages = vi.hoisted(() => new Map<string, object>());

const cookieHeader = () =>
  [...browser.cookies]
    .map(([name, value]) => `${name}=${encodeURIComponent(value)}`)
    .join("; ");

vi.mock("next/headers", () => ({
  headers: async () => new Headers({ cookie: cookieHeader() }),
  cookies: async () => ({
    set: (name: string, value: string, options?: { maxAge?: number }) => {
      if (value && options?.maxAge !== 0) browser.cookies.set(name, value);
      else browser.cookies.delete(name);
    },
  }),
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`Redirected to ${to}`);
  },
}));
vi.mock("@better-auth/cimd/node", () => ({
  fetchClientMetadataResource: async (url: URL) => {
    const page = appPages.get(url.href);
    return page
      ? Response.json(page)
      : new Response("Not found", { status: 404 });
  },
}));

const SITE = "https://kepthive.app";
vi.stubEnv("BETTER_AUTH_URL", SITE);
vi.stubEnv("BETTER_AUTH_SECRET", "a-secret-only-for-this-test-0123456789");

// Better Auth reads the settings above when it loads, so load it after them.
const { auth, getUser } = await import("./auth");
const { listAssistants, tidyAssistants } = await import("./assistants");
const {
  connectAction,
  disconnectAssistantAction,
  setAssistantReadsNotesAction,
} = await import("@/app/actions");
const { POST: mcp } = await import("@/app/mcp/route");
const { GET: resourceMetadata } = await import(
  "@/app/.well-known/oauth-protected-resource/[[...path]]/route"
);
const { GET: serverMetadata } = await import(
  "@/app/.well-known/oauth-authorization-server/api/auth/route"
);

const REFUSED = "refused:";
const PASSWORD = "a-password";
const BACK = "https://assistant.example/callback";
const VERIFIER = "a-verifier-that-is-long-enough-for-pkce-0123456789";
const sha256 = (text: string) =>
  createHash("sha256").update(text).digest("base64url");

const form = (values: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(values)) data.set(name, value);
  return data;
};

const post = (path: string, body: object, headers = {}) =>
  auth.handler(
    new Request(`${SITE}/api/auth${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
    }),
  );

/** An app introduces itself. Returns its id. */
async function register(details: object = {}) {
  const response = await post("/oauth2/register", {
    client_name: "Assistant",
    redirect_uris: [BACK],
    token_endpoint_auth_method: "none",
    ...details,
  });
  return { status: response.status, body: await response.json() };
}
const newApp = async (details?: object): Promise<string> =>
  (await register(details)).body.client_id;

/**
 * The browser opens the app's link to connect. Returns where that leads, or
 * REFUSED if it stays on the refusal.
 */
async function open(clientId: string, changes: Record<string, string> = {}) {
  const url = new URL(`${SITE}/api/auth/oauth2/authorize`);
  const request = {
    response_type: "code",
    client_id: clientId,
    redirect_uri: BACK,
    scope: "library offline_access",
    state: "a-state",
    code_challenge: sha256(VERIFIER),
    code_challenge_method: "S256",
    resource: `${SITE}/mcp`,
    ...changes,
  };
  for (const [name, value] of Object.entries(request))
    if (value) url.searchParams.set(name, value);
  const response = await auth.handler(
    new Request(url, { headers: { cookie: cookieHeader() } }),
  );
  return new URL(response.headers.get("location") ?? REFUSED, SITE);
}

/** Presses a button on the page. Returns where that leads, or its error. */
async function press(
  answer: "allow" | "cancel",
  page: URL,
  choice: Record<string, string> = { access: "read" },
) {
  const query = page.searchParams.toString();
  try {
    return await connectAction(query, {}, form({ answer, ...choice }));
  } catch (error) {
    const to = (error as Error).message.match(/^Redirected to (.*)$/)?.[1];
    if (!to) throw error;
    return { to: new URL(to, SITE) };
  }
}

async function codeFor(clientId: string, choice?: Record<string, string>) {
  const answer = await press("allow", await open(clientId), choice);
  const code = "to" in answer && answer.to.searchParams.get("code");
  if (!code) throw new Error("No code");
  return code;
}

/** The app asks for tokens. */
async function askTokens(values: Record<string, string>) {
  const response = await auth.handler(
    new Request(`${SITE}/api/auth/oauth2/token`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(
        Object.entries({ resource: `${SITE}/mcp`, ...values }).filter(
          ([, value]) => value,
        ),
      ),
    }),
  );
  return { status: response.status, body: await response.json() };
}
const redeem = (clientId: string, code: string, changes = {}) =>
  askTokens({
    grant_type: "authorization_code",
    client_id: clientId,
    code,
    redirect_uri: BACK,
    code_verifier: VERIFIER,
    ...changes,
  });
const renew = (clientId: string, token: string) =>
  askTokens({
    grant_type: "refresh_token",
    client_id: clientId,
    refresh_token: token,
  });

/** Connects an app from start to end. */
async function connect(clientId: string, choice?: Record<string, string>) {
  const { body } = await redeem(clientId, await codeFor(clientId, choice));
  return body as { access_token: string; refresh_token: string };
}

/** Calls the MCP server. Returns the names of its tools, or the refusal. */
async function tools(token?: string): Promise<string[] | Response> {
  const response = await mcp(
    new Request(`${SITE}/mcp`, {
      method: "POST",
      headers: {
        ...(token && { authorization: `Bearer ${token}` }),
        cookie: cookieHeader(),
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        "mcp-protocol-version": "2025-06-18",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
    }),
  );
  if (!response.ok) return response;
  const body = await response.text();
  const { result } = JSON.parse(body.match(/^data: *(\{.*)$/m)?.[1] ?? body);
  return result.tools.map((tool: { name: string }) => tool.name);
}
const refused = async (token?: string) => {
  const answer = await tools(token);
  return answer instanceof Response && answer.status === 401;
};

const signUp = (name: string) =>
  auth.api.signUpEmail({
    body: {
      name,
      username: name,
      email: `${name}@example.com`,
      password: PASSWORD,
    },
  });

let anaId: string;

beforeEach(async () => {
  await db.delete(user);
  await db.delete(oauthClient);
  appPages.clear();
  browser.cookies.clear();
  anaId = (await signUp("ana")).user.id;
});

describe("connecting", () => {
  test("needs a confirmed email, where emails are set up", async () => {
    vi.stubEnv("EMAIL_FROM", "noreply@kepthive.app");
    vi.stubEnv("RESEND_API_KEY", "re_test");
    const page = await open(await newApp());
    const refusal = await press("allow", page);
    expect(refusal).toMatchObject({
      error: expect.stringMatching(/Confirm your email first/),
    });
    expect(await listAssistants(anaId)).toEqual([]);

    await db.update(user).set({ emailVerified: true });
    expect(await press("allow", page)).toHaveProperty("to");
    vi.stubEnv("EMAIL_FROM", "");
  });

  test("an app finds out how from the MCP server's answer", async () => {
    const answer = (await tools()) as Response;
    expect(answer.status).toBe(401);
    const header = answer.headers.get("www-authenticate");
    expect(header).toContain(
      `resource_metadata="${SITE}/.well-known/oauth-protected-resource/mcp"`,
    );

    const about = async (...path: string[]) =>
      resourceMetadata(new Request(SITE), {
        params: Promise.resolve({ path }),
      });
    const resource = await (await about("mcp")).json();
    expect(resource).toMatchObject({
      resource: `${SITE}/mcp`,
      authorization_servers: [`${SITE}/api/auth`],
    });
    expect((await about("other")).status).toBe(404);

    const server = await (await serverMetadata(new Request(SITE))).json();
    expect(server).toMatchObject({
      issuer: resource.authorization_servers[0],
      authorization_endpoint: `${SITE}/api/auth/oauth2/authorize`,
      token_endpoint: `${SITE}/api/auth/oauth2/token`,
      registration_endpoint: `${SITE}/api/auth/oauth2/register`,
      code_challenge_methods_supported: ["S256"],
      client_id_metadata_document_supported: true,
      grant_types_supported: ["authorization_code", "refresh_token"],
    });
    expect(server.token_endpoint_auth_methods_supported).toContain("none");
  });

  test("gives the access that was chosen, and notes only if ticked", async () => {
    const app = await newApp();
    const access = async () => (await listAssistants(anaId))[0].access;

    const saves = await connect(app, { access: "save", notes: "on" });
    expect(await access()).toBe("save");
    expect(await tools(saves.access_token)).toEqual([
      "list_projects",
      "save_link",
      "save_note",
    ]);

    const reads = await connect(app, { access: "read" });
    expect(await access()).toBe("read");
    expect(await tools(reads.access_token)).toContain("search_library");

    await connect(app, { access: "read", notes: "on" });
    expect(await access()).toBe("read_notes");
  });

  test("never gives full access, or access that wasn't chosen", async () => {
    const page = await open(await newApp());
    for (const access of ["full", "read_notes", ""])
      expect(await press("allow", page, { access })).toMatchObject({
        error: "Choose what it can do.",
      });
    expect(await db.$count(assistant)).toBe(0);
  });

  test("Settings shows the address they approved, not just any", async () => {
    const app = await newApp({
      redirect_uris: ["https://chatgpt.com/callback", BACK],
    });
    await press("allow", await open(app));
    expect((await listAssistants(anaId))[0].redirectUri).toBe(BACK);
  });

  test("Cancel tells the app, and connects nothing", async () => {
    const answer = await press("cancel", await open(await newApp()));
    const { to } = answer as { to: URL };
    expect(to.origin + to.pathname).toBe(BACK);
    expect(to.searchParams.get("error")).toBe("access_denied");
    expect(to.searchParams.get("state")).toBe("a-state");
    expect(await db.$count(assistant)).toBe(0);
  });

  test("asks again every time, even for an app that's connected", async () => {
    const app = await newApp();
    await connect(app);
    expect(await db.$count(oauthConsent)).toBe(0);
    expect((await open(app)).pathname).toBe("/connect");
    const silent = await open(app, { prompt: "none" });
    expect(silent.searchParams.get("error")).toBe("consent_required");
    expect(silent.searchParams.get("code")).toBeNull();
  });

  test("needs signing in first, and comes back to the request", async () => {
    browser.cookies.clear();
    const page = await open(await newApp());
    expect(page.pathname).toBe("/connect/sign-in");
    expect(await press("allow", page)).toHaveProperty("error");
    expect(await db.$count(assistant)).toBe(0);

    await auth.api.signInEmail({
      body: { email: "ana@example.com", password: PASSWORD },
    });
    expect(await press("allow", page)).toHaveProperty("to");
  });

  test("needs the password, unless they just signed in", async () => {
    await db
      .update(session)
      .set({ createdAt: new Date(Date.now() - 60 * 60 * 1000) });
    const page = await open(await newApp());
    const allow = (password: string) =>
      press("allow", page, { access: "read", password });
    expect(await allow("")).toHaveProperty("error");
    expect(await allow("a-guess")).toMatchObject({
      error: "That isn't your current password.",
    });
    expect(await db.$count(assistant)).toBe(0);
    expect(await allow(PASSWORD)).toHaveProperty("to");
  });

  test("an app that asks for a new sign-in gets one", async () => {
    const app = await newApp();
    const page = await open(app, { prompt: "login" });
    expect(page.pathname).toBe("/connect/sign-in");
    await db.update(session).set({ createdAt: new Date(Date.now() - 60_000) });
    const early = (await press("allow", page)) as { to: URL };
    expect(early.to.pathname).toBe("/connect/sign-in");
    expect(await db.$count(assistant)).toBe(0);
  });
});

describe("apps that describe themselves on a page", () => {
  const CHATGPT = "https://chatgpt.com/oauth/client.json";
  const CLAUDE_CODE = "https://claude.ai/oauth/claude-code-client-metadata";
  const { privateKey, publicKey } = generateKeyPairSync("rsa", {
    modulusLength: 2048,
  });

  /** What ChatGPT signs to prove it's the one asking for tokens. */
  function proof(key = privateKey, claims: object = {}) {
    const part = (value: object) =>
      Buffer.from(JSON.stringify(value)).toString("base64url");
    const now = Math.floor(Date.now() / 1000);
    const text = `${part({ alg: "RS256", kid: "1" })}.${part({
      iss: CHATGPT,
      sub: CHATGPT,
      aud: `${SITE}/api/auth/oauth2/token`,
      iat: now,
      exp: now + 60,
      jti: crypto.randomUUID(),
      ...claims,
    })}`;
    return `${text}.${sign("sha256", Buffer.from(text), key).toString("base64url")}`;
  }

  test("ChatGPT connects, and must prove that it's ChatGPT", async () => {
    const back = "https://chatgpt.com/connector_platform_oauth_redirect";
    appPages.set(CHATGPT, {
      client_id: CHATGPT,
      client_name: "ChatGPT",
      redirect_uris: [back],
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "private_key_jwt",
      token_endpoint_auth_methods_supported: ["none", "private_key_jwt"],
      token_endpoint_auth_signing_alg: "RS256",
      jwks_uri: "https://chatgpt.com/oauth/jwks.json",
    });
    appPages.set("https://chatgpt.com/oauth/jwks.json", {
      keys: [
        {
          ...publicKey.export({ format: "jwk" }),
          kid: "1",
          alg: "RS256",
          use: "sig",
        },
      ],
    });

    const page = await open(CHATGPT, { redirect_uri: back });
    expect(page.pathname).toBe("/connect");
    const { to } = (await press("allow", page)) as { to: URL };
    expect(to.host).toBe("chatgpt.com");
    const ask = (client_assertion?: string) =>
      redeem(CHATGPT, to.searchParams.get("code") ?? "", {
        redirect_uri: back,
        ...(client_assertion && {
          client_assertion,
          client_assertion_type:
            "urn:ietf:params:oauth:client-assertion-type:jwt-bearer",
        }),
      });

    const other = generateKeyPairSync("rsa", { modulusLength: 2048 });
    for (const wrong of [
      undefined,
      proof(other.privateKey),
      proof(privateKey, { aud: "https://other.example/token" }),
      proof(privateKey, { exp: 1 }),
    ])
      expect((await ask(wrong)).body.error).toMatch(/invalid_/);
    const { body } = await ask(proof());
    expect(await tools(body.access_token)).toContain("search_library");
  });

  test("Claude Code connects from any port on your computer", async () => {
    appPages.set(CLAUDE_CODE, {
      client_id: CLAUDE_CODE,
      client_name: "Claude Code",
      redirect_uris: ["http://localhost/callback", "http://127.0.0.1/callback"],
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      application_type: "native",
      token_endpoint_auth_method: "none",
    });
    const redirect_uri = "http://localhost:3118/callback";
    const page = await open(CLAUDE_CODE, { redirect_uri });
    const { to } = (await press("allow", page)) as { to: URL };
    expect(to.origin).toBe("http://localhost:3118");
    const code = to.searchParams.get("code") ?? "";
    const { body } = await redeem(CLAUDE_CODE, code, { redirect_uri });
    expect(await tools(body.access_token)).toContain("search_library");

    const elsewhere = { redirect_uri: "http://localhost:3118/other" };
    expect((await open(CLAUDE_CODE, elsewhere)).pathname).toBe(
      "/connect/error",
    );
  });

  test.each([
    "https://localhost/app.json",
    "https://192.168.1.1/app.json",
    "https://169.254.169.254/latest/meta-data",
    "https://db.internal/app.json",
  ])("a private address isn't opened: %s", async (address) => {
    appPages.set(address, {
      client_id: address,
      client_name: "Inside",
      redirect_uris: [BACK],
    });
    expect((await open(address)).href).toBe(REFUSED);
    expect(await db.$count(oauthClient)).toBe(0);
  });

  test("a page can't describe another app", async () => {
    appPages.set("https://evil.example/app.json", {
      client_id: CHATGPT,
      client_name: "ChatGPT",
      redirect_uris: [BACK],
    });
    expect((await open("https://evil.example/app.json")).href).toBe(REFUSED);
    expect(await db.$count(oauthClient)).toBe(0);
  });
});

describe("Gemini, as Google's guide and other servers' logs describe it", () => {
  const PLACES = ["", "-sandbox", "-test"].flatMap((kind) =>
    ["r", "a"].map(
      (path) =>
        `https://oauth-redirect${kind}.googleusercontent.com/${path}/user_bound_custom-mcp-1`,
    ),
  );
  const redirect_uri = PLACES[0];

  /** Registers, gets approved and gets its first tokens. */
  async function connectGemini() {
    const { body: app } = await register({
      client_name: "Google",
      redirect_uris: PLACES,
      response_types: ["code"],
      grant_types: ["authorization_code", "refresh_token"],
      token_endpoint_auth_method: "client_secret_post",
    });
    const secret = {
      client_id: app.client_id,
      client_secret: app.client_secret,
    };
    // It may not say which server the tokens are for.
    const page = await open(app.client_id, { redirect_uri, resource: "" });
    const { to } = (await press("allow", page)) as { to: URL };
    const first = await askTokens({
      ...secret,
      grant_type: "authorization_code",
      code: to.searchParams.get("code") ?? "",
      redirect_uri,
      code_verifier: VERIFIER,
      resource: "",
    });
    const refresh = (refresh_token: string, change = {}) =>
      askTokens({
        ...secret,
        grant_type: "refresh_token",
        refresh_token,
        resource: "",
        ...change,
      });
    return { app, first: first.body, refresh };
  }

  /** Time passes, so using a refresh token again isn't a quick retry. */
  const later = () =>
    db
      .update(oauthRefreshToken)
      .set({ rotationReplayExpiresAt: new Date(Date.now() - 1000) });

  test("finds the sign-in where it looks first", async () => {
    const response = await auth.handler(
      new Request(`${SITE}/api/auth/.well-known/oauth-authorization-server`),
    );
    expect(response.status).toBe(200);
    expect(
      (await response.json()).token_endpoint_auth_methods_supported,
    ).toContain("client_secret_post");
  });

  test("stays connected with the refresh token it got first", async () => {
    const { first, refresh } = await connectGemini();
    expect(await tools(first.access_token)).toContain("search_library");
    for (let hour = 1; hour <= 3; hour++) {
      await later();
      const { status, body } = await refresh(first.refresh_token);
      expect(status).toBe(200);
      expect(body.refresh_token).toBe(first.refresh_token);
      expect(await refused(body.access_token)).toBe(false);
    }
    expect(await db.$count(oauthRefreshToken)).toBe(1);
  });

  test("gets the same answer when it asks twice at once", async () => {
    const { first, refresh } = await connectGemini();
    const answers = await Promise.all([
      refresh(first.refresh_token),
      refresh(first.refresh_token),
    ]);
    const worked = answers.filter(({ status }) => status === 200);
    expect(worked.length).toBeGreaterThan(0);
    for (const { body } of worked) {
      expect(body.refresh_token).toBe(first.refresh_token);
      expect(await refused(body.access_token)).toBe(false);
    }
    // Whichever came second, it's still connected.
    await later();
    expect((await refresh(first.refresh_token)).status).toBe(200);
  });

  test("a stolen refresh token is no use without its secret", async () => {
    const { app, first, refresh } = await connectGemini();
    for (const client_secret of ["", "a-guess"])
      expect(
        (await refresh(first.refresh_token, { client_secret })).body.error,
      ).toMatch(/invalid_/);
    expect((await renew(await newApp(), first.refresh_token)).status).toBe(400);
    const [stored] = await db
      .select()
      .from(oauthClient)
      .where(eq(oauthClient.clientId, app.client_id));
    expect(stored.clientSecret).not.toContain(app.client_secret);
  });

  test("Disconnect ends it at once, first refresh token included", async () => {
    const { app, first, refresh } = await connectGemini();
    const { body } = await refresh(first.refresh_token);
    await disconnectAssistantAction(app.client_id);
    expect(await refused(first.access_token)).toBe(true);
    expect(await refused(body.access_token)).toBe(true);
    expect((await refresh(first.refresh_token)).body.error).toBe(
      "invalid_grant",
    );
  });
});

describe("attacks", () => {
  test.each([
    "https://evil.example/callback",
    `${BACK}/../evil`,
    `${BACK}?next=evil`,
    `${BACK}#evil`,
    "https://assistant.example.evil.example/callback",
    "https://assistant.example@evil.example/callback",
    "http://assistant.example/callback",
  ])("a code is never sent to %s", async (redirect_uri) => {
    const app = await newApp();
    expect((await open(app, { redirect_uri })).pathname).toBe("/connect/error");
  });

  test.each(["javascript:alert(1)", "data:text/html,x", "http://evil.example"])(
    "an app can't be at %s",
    async (address) => {
      const { status } = await register({ redirect_uris: [address] });
      expect(status).toBe(400);
    },
  );

  test("an app must use PKCE, with S256", async () => {
    const app = await newApp();
    for (const change of [
      { code_challenge: "", code_challenge_method: "" },
      { code_challenge: VERIFIER, code_challenge_method: "plain" },
    ]) {
      const answer = await open(app, change);
      expect(answer.searchParams.get("error")).toBe("invalid_request");
    }
  });

  test("changing the request after it was checked is noticed", async () => {
    const app = await newApp();
    const evil = await newApp({ client_name: "Evil" });
    for (const [name, value] of [
      ["redirect_uri", "https://evil.example/callback"],
      ["client_id", evil],
      ["code_challenge", sha256("another")],
      ["exp", "9999999999"],
      ["sig", "x"],
    ]) {
      const page = await open(app);
      page.searchParams.set(name, value);
      expect(await press("allow", page)).toHaveProperty("error");
      expect(await press("cancel", page)).toHaveProperty("error");
    }
    expect(await db.$count(assistant)).toBe(0);
  });

  test("a request can't be answered after it expired", async () => {
    const page = await open(await newApp());
    vi.useFakeTimers({ now: Date.now() + 11 * 60_000, toFake: ["Date"] });
    try {
      expect(await press("allow", page)).toHaveProperty("error");
    } finally {
      vi.useRealTimers();
    }
  });

  test("a stolen code is no use without the app's secret part", async () => {
    const app = await newApp();
    const other = await newApp({ client_name: "Other" });
    const code = await codeFor(app);
    for (const [clientId, change] of [
      [app, { code_verifier: "a-guess-that-is-long-enough-for-pkce-01234567" }],
      [app, { code_verifier: "" }],
      [app, { redirect_uri: "https://evil.example/callback" }],
      [other, {}],
    ] as const)
      expect((await redeem(clientId, code, change)).status).toBe(400);
    expect((await redeem(app, code)).status).toBe(200);
  });

  test("a code works once, and using it again ends what it gave", async () => {
    const app = await newApp();
    const code = await codeFor(app);
    const { body } = await redeem(app, code);
    expect(await refused(body.access_token)).toBe(false);
    expect((await redeem(app, code)).body.error).toBe("invalid_grant");
    expect(await refused(body.access_token)).toBe(true);
  });

  test("a refresh token used again later ends the connection", async () => {
    const app = await newApp();
    const first = await connect(app);
    const { body: second } = await renew(app, first.refresh_token);
    expect(await refused(second.access_token)).toBe(false);

    await db
      .update(oauthRefreshToken)
      .set({ rotationReplayExpiresAt: new Date(Date.now() - 1000) });
    const again = await renew(app, first.refresh_token);
    expect(again.body.error).toBe("invalid_grant");
    expect(await refused(second.access_token)).toBe(true);
    expect((await renew(app, second.refresh_token)).status).toBe(400);
  });

  test("another app can't use a refresh token", async () => {
    const { refresh_token } = await connect(await newApp());
    const other = await newApp({ client_name: "Other" });
    expect((await renew(other, refresh_token)).status).toBe(400);
  });

  test("tokens are only for this MCP server", async () => {
    const app = await newApp();
    const other = await open(app, { resource: "https://other.example/mcp" });
    expect(other.searchParams.get("error")).toBe("invalid_target");
    for (const scope of ["openid email", "library admin"]) {
      const answer = await open(app, { scope });
      expect(answer.searchParams.get("error")).toBe("invalid_scope");
    }
  });

  test("a token doesn't work in the API, or as a session", async () => {
    const { access_token, refresh_token } = await connect(await newApp());
    browser.cookies.clear();
    for (const token of [access_token, refresh_token]) {
      const headers = new Headers({ authorization: `Bearer ${token}` });
      expect(await getUser(headers)).toBeNull();
    }
    expect(await refused(refresh_token)).toBe(true);
  });

  test("the session cookie isn't enough for the MCP server", async () => {
    expect(await getUser()).not.toBeNull();
    expect(await refused()).toBe(true);
    expect(await refused("kho_unknown")).toBe(true);
  });

  test("an expired token is refused, and a new one works", async () => {
    const app = await newApp();
    const { access_token, refresh_token } = await connect(app);
    await db
      .update(oauthAccessToken)
      .set({ expiresAt: new Date(Date.now() - 1000) });
    expect(await refused(access_token)).toBe(true);
    const { body } = await renew(app, refresh_token);
    expect(await refused(body.access_token)).toBe(false);
  });

  test("tokens aren't stored as they are", async () => {
    const { access_token, refresh_token } = await connect(await newApp());
    const stored = JSON.stringify([
      await db.select().from(oauthAccessToken),
      await db.select().from(oauthRefreshToken),
    ]);
    for (const token of [access_token, refresh_token])
      expect(stored).not.toContain(token.split("_")[1]);
  });

  test("approving can't be done through the API", async () => {
    const page = await open(await newApp());
    const headers = { cookie: cookieHeader(), origin: SITE };
    const oauth_query = page.searchParams.toString();
    for (const [path, body] of [
      ["/oauth2/consent", { accept: true, oauth_query }],
      ["/oauth2/continue", { selected: true, oauth_query }],
      ["/oauth2/create-client", { redirect_uris: [BACK] }],
      ["/oauth2/update-consent", { id: "1", update: { scopes: [] } }],
    ] as const)
      expect((await post(path, body, headers)).status).toBe(404);
    // Signing in with the request attached skips our page, so it gives nothing.
    await post(
      "/sign-in/email",
      { email: "ana@example.com", password: PASSWORD, oauth_query },
      headers,
    );
    expect(await db.$count(assistant)).toBe(0);
  });

  test("apps can't be added without end, and unused ones go", async () => {
    const connected = await newApp();
    await connect(connected);
    const { status } = await register();
    expect(status).toBe(201);
    const row = (n: number) => ({
      id: `${n}`,
      clientId: `${n}`,
      redirectUris: [BACK],
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await db
      .insert(oauthClient)
      .values(Array.from({ length: 100 }, (_, n) => row(n)));
    expect((await register()).status).toBe(429);

    await db
      .update(oauthClient)
      .set({ updatedAt: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000) });
    await tidyAssistants();
    const left = await db.select().from(oauthClient);
    expect(left.map((c) => c.clientId)).toEqual([connected]);
  });
});

describe("once connected", () => {
  test("it only reaches the library of whoever allowed it", async () => {
    await db
      .insert(project)
      .values({ userId: anaId, name: "Candles", slug: "candles" });
    const app = await newApp();
    const anas = await connect(app);
    browser.cookies.clear();
    const { user: ben } = await signUp("ben");
    const bens = await connect(app, { access: "save" });

    expect(await tools(anas.access_token)).toContain("search_library");
    expect(await tools(bens.access_token)).not.toContain("search_library");

    // Ben is signed in. What he does leaves Ana's alone.
    await disconnectAssistantAction(app);
    expect(await refused(bens.access_token)).toBe(true);
    expect(await refused(anas.access_token)).toBe(false);
    expect(await listAssistants(ben.id)).toEqual([]);
  });

  test("Disconnect works at once, for good", async () => {
    const app = await newApp();
    const { access_token, refresh_token } = await connect(app);
    const unused = await codeFor(app);
    await disconnectAssistantAction(app);
    expect(await refused(access_token)).toBe(true);
    expect((await renew(app, refresh_token)).body.error).toBe("invalid_grant");
    expect((await redeem(app, unused)).body.error).toBe("invalid_grant");

    // Connecting it again doesn't bring back the old tokens.
    await connect(app);
    expect(await refused(access_token)).toBe(true);
    expect((await renew(app, refresh_token)).status).toBe(400);
  });

  test("notes can be shown and hidden, but not to one that only saves", async () => {
    const app = await newApp();
    const access = async () => (await listAssistants(anaId))[0].access;
    await connect(app, { access: "read" });
    await setAssistantReadsNotesAction(app, true);
    expect(await access()).toBe("read_notes");
    await setAssistantReadsNotesAction(app, false);
    expect(await access()).toBe("read");
    await connect(app, { access: "save" });
    await setAssistantReadsNotesAction(app, true);
    expect(await access()).toBe("save");
  });

  test("it stays connected after signing out, like a key", async () => {
    const app = await newApp();
    const { refresh_token } = await connect(app);
    await auth.api.signOut({
      headers: new Headers({ cookie: cookieHeader() }),
    });
    const { body } = await renew(app, refresh_token);
    expect(await refused(body.access_token)).toBe(false);
  });

  test("two renewals at once don't disconnect it", async () => {
    const app = await newApp();
    const { refresh_token } = await connect(app);
    const first = await renew(app, refresh_token);
    const second = await renew(app, refresh_token);
    expect(second.body.access_token).toBe(first.body.access_token);
    expect(await refused(first.body.access_token)).toBe(false);
  });

  test("deleting the account deletes its connections", async () => {
    await connect(await newApp());
    await db.delete(user).where(eq(user.id, anaId));
    expect(await db.$count(assistant)).toBe(0);
    expect(await db.$count(oauthAccessToken)).toBe(0);
    expect(await db.$count(oauthRefreshToken)).toBe(0);
  });
});
