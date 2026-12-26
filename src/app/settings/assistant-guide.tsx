import type { ReactNode } from "react";

/** Text to copy: one click selects all of it. */
const Copyable = ({ children }: { children: string }) => (
  <pre className="select-all whitespace-pre-wrap break-words border-l-[3px] border-honey bg-honey-soft px-2 py-1 text-xs text-ink">
    {children}
  </pre>
);

function App({ name, children }: { name: string; children: ReactNode }) {
  return (
    <details>
      <summary className="cursor-pointer text-sm">{name}</summary>
      <div className="muted mt-2 space-y-2 pb-2 pl-4">{children}</div>
    </details>
  );
}

/**
 * How to connect each AI assistant to this copy's MCP server. Apps change their
 * menus often: docs/assistants.md has the details, and when each was checked.
 */
export function AssistantGuide({
  address,
  local,
  canConnect,
}: {
  address: string;
  /** On your own computer, only apps that run there too can reach it. */
  local: boolean;
  /** Whether apps can sign in here. If not, they all need a key. */
  canConnect: boolean;
}) {
  return (
    <>
      <p className="muted">This is the address to give your app:</p>
      <Copyable>{address}</Copyable>
      {canConnect && <BySigningIn address={address} local={local} />}
      <WithKey address={address} local={local} />
      <App name="Something isn't working">
        <ul className="list-disc space-y-1 pl-4">
          <li>
            <strong>It can save, but not search or open anything:</strong> it
            was only allowed to save. Connect it again, or create another key,
            and choose save and read.
          </li>
          <li>
            <strong>It can't see your notes:</strong> press{" "}
            <strong>Let it read my notes</strong> next to it, here or under API
            keys.
          </li>
          <li>
            <strong>A new tool is missing:</strong> refresh Kepthive's tools in
            the app, or start a new chat.
          </li>
          <li>
            <strong>It asks you to sign in again, or error 401:</strong> it was
            disconnected, wasn't used for 30 days, or its key was revoked or
            made on another copy of Kepthive.
          </li>
          <li>
            <strong>It says it isn't a known app or client:</strong> remove
            Kepthive from the app, and add it again.
          </li>
        </ul>
      </App>
      <p className="muted">
        <strong>Stay safe:</strong> only allow an app when you started
        connecting it yourself. Give each one that needs a key its own, and
        never paste a key into a chat. Have the app ask you before it saves or
        moves anything.
      </p>
    </>
  );
}

type Props = { address: string; local: boolean };

/** Apps that open Kepthive's sign-in, so there's no key to copy. */
function BySigningIn({ address, local }: Props) {
  return (
    <div className="space-y-2">
      <h3 className="label">By signing in</h3>
      <p className="muted">
        The app opens a Kepthive page, where you choose if it can read your
        library and your notes, or only save. Then try it: ask “What are my
        Kepthive projects?” in a new chat.
      </p>
      {!local && (
        <>
          <App name="ChatGPT">
            <p>
              On the web, open{" "}
              <a href="https://chatgpt.com/plugins" className="underline">
                Plugins
              </a>
              , press <strong>Add</strong> and choose{" "}
              <strong>Add custom MCP server</strong>. Name it Kepthive, enter
              the address above as the Server URL, and choose{" "}
              <strong>OAuth</strong>. Tick{" "}
              <strong>I understand and want to continue</strong>, then press{" "}
              <strong>Create as a plugin</strong>.
            </p>
            <p>
              Install it, and sign in to Kepthive when it asks. In a new chat,
              type @ and choose Kepthive.
            </p>
            <p>
              Missing somewhere else, such as the desktop app? Check that you're
              signed in to the same ChatGPT account there.
            </p>
            <p>
              No <strong>Add custom MCP server</strong>? It may need developer
              mode, in ChatGPT's settings. In a workspace, an admin decides who
              can add one.
            </p>
          </App>
          <App name="Gemini app">
            <p>
              On a computer, open{" "}
              <a href="https://gemini.google.com" className="underline">
                Gemini
              </a>
              , then More → Customize → Connectors, and press{" "}
              <strong>+ Custom</strong>. Enter the address above and press{" "}
              <strong>Next</strong>.
            </p>
            <p>
              Sign in to Kepthive when it asks. The page should show Google's
              address, <code>oauth-redirect.googleusercontent.com</code>. Then
              press <strong>Connect</strong>. In a new chat, type @ and choose
              Kepthive.
            </p>
            <p>
              Can't find it? It may be under Settings → Connected Apps. Google
              is still rolling this out, so it depends on your account and
              country. If it doesn't work for you,{" "}
              <a
                href="https://github.com/claudiunz/kepthive/issues"
                className="underline"
              >
                open an issue
              </a>
              .
            </p>
          </App>
          <App name="Claude, on the web, desktop or phone">
            <p>
              On the web or desktop, open Customize → Connectors (or Plugins),
              choose <strong>Add custom connector</strong> and enter the address
              above. If it asks how to sign in, choose <strong>OAuth</strong>.
              Then press <strong>Connect</strong>.
            </p>
          </App>
        </>
      )}
      <App name="Claude Code">
        {!local && (
          <p>
            If you connected Claude above and use the same account, it's already
            there: type <code>/mcp</code> to check. Otherwise:
          </p>
        )}
        <p>
          Run this in a terminal. Then type <code>/mcp</code> in Claude Code,
          choose kepthive and sign in.
        </p>
        <Copyable>
          {`claude mcp add --transport http --scope user kepthive ${address}`}
        </Copyable>
      </App>
    </div>
  );
}

/** Apps that can't open a sign-in page, or where a key is simpler. */
function WithKey({ address, local }: Props) {
  const antigravity = {
    mcpServers: {
      kepthive: {
        serverUrl: address,
        headers: { Authorization: "Bearer YOUR_KEY" },
      },
    },
  };

  return (
    <div className="space-y-2">
      <h3 className="label">With a key</h3>
      <p className="muted">
        Under API keys below, create a key just for this app that{" "}
        <strong>can save and read</strong>. One that{" "}
        <strong>can only save</strong> can't search, open or sort anything, and
        you can't change that later. Your notes stay hidden until you press{" "}
        <strong>Let it read my notes</strong> next to the key.
      </p>
      <App name="Antigravity">
        <p>
          Add this to <code>~/.gemini/config/mcp_config.json</code>, with your
          key. If the file already has <code>mcpServers</code>, add only the{" "}
          <code>kepthive</code> part inside it. Then restart Antigravity.
        </p>
        <Copyable>{JSON.stringify(antigravity, null, 2)}</Copyable>
        <p>
          It's then under Plugins → Installed → MCP Servers. Can't see that? In
          Settings → General, set the interface layout to Software Engineering.
        </p>
      </App>
      {!local && (
        <App name="Muse, or another that sets itself up">
          <p>
            Send it this message, then paste the key only where it asks for a
            credential, never in the chat:
          </p>
          <Copyable>
            {`Create a custom connector called Kepthive. It's a remote MCP server at ${address} using streamable HTTP, with a bearer token. Send the header "User-Agent: Kepthive-Connector/1.0" with every request. Ask me for the token securely, then list its tools.`}
          </Copyable>
        </App>
      )}
      <App name="Another app">
        <p>
          Choose streamable HTTP, and send the header{" "}
          <code>Authorization: Bearer YOUR_KEY</code>.
        </p>
      </App>
    </div>
  );
}
