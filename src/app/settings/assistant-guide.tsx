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
}: {
  address: string;
  /** On your own computer, only apps that run there too can reach it. */
  local: boolean;
}) {
  const antigravity = {
    mcpServers: {
      kepthive: {
        serverUrl: address,
        headers: { Authorization: "Bearer YOUR_KEY" },
      },
    },
  };

  return (
    <>
      <ol className="muted list-decimal space-y-2 pl-5">
        <li>
          Under API keys below, create a key just for this assistant that{" "}
          <strong>can save and read</strong>. With one that{" "}
          <strong>can only save</strong>, it can't search, open or sort
          anything, and you can't change that later.
        </li>
        <li>
          Your notes, and summaries written with them, stay hidden from it. To
          include them, press <strong>Let it read my notes</strong> next to the
          key.
        </li>
        <li>
          Connect your app to this address, with the key. The steps for each app
          are below:
          <span className="mt-1 block">
            <Copyable>{address}</Copyable>
          </span>
        </li>
        <li>Try it: ask “What are my Kepthive projects?” in a new chat.</li>
      </ol>

      <div className="space-y-2">
        {!local && (
          <App name="Claude, on the web, desktop or phone">
            <p>
              On the web or desktop, open Customize → Connectors (or Plugins),
              choose <strong>Add custom connector</strong> and enter the address
              above. Keep the sign-in method on <strong>API key</strong> and
              paste your key. If you can choose how the key is sent, pick the
              option with <code>Bearer</code>.
            </p>
            <p>
              If you see <strong>Request headers</strong> instead, choose No
              sign-in, and add the header <code>authorization</code> with the
              value <code>Bearer YOUR_KEY</code>. If you see neither, your
              account can't connect with a key yet.
            </p>
          </App>
        )}
        <App name="Claude Code">
          {!local && (
            <p>
              If you connected Claude above and use the same account, it's
              already there: type <code>/mcp</code> to check. Otherwise, run
              this in a terminal, with your key:
            </p>
          )}
          {local && <p>Run this in a terminal, with your key:</p>}
          <Copyable>
            {`claude mcp add --transport http --scope user kepthive ${address} --header "Authorization: Bearer YOUR_KEY"`}
          </Copyable>
        </App>
        <App name="Antigravity">
          <p>
            Add this to <code>~/.gemini/config/mcp_config.json</code>, with your
            key. If the file already has <code>mcpServers</code>, add only the{" "}
            <code>kepthive</code> part inside it. Then restart Antigravity.
          </p>
          <Copyable>{JSON.stringify(antigravity, null, 2)}</Copyable>
          <p>
            It's then under Plugins → Installed → MCP Servers. Can't see that?
            In Settings → General, set the interface layout to Software
            Engineering.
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
        <App name="Something isn't working">
          <ul className="list-disc space-y-1 pl-4">
            <li>
              <strong>It can save, but not search or open anything:</strong> its
              key can only save. Create one that can save and read, connect with
              that, and revoke the first.
            </li>
            <li>
              <strong>A new tool is missing:</strong> refresh Kepthive's tools
              in the app, or start a new chat.
            </li>
            <li>
              <strong>Error 401:</strong> the key is wrong, revoked, or was made
              on another copy of Kepthive.
            </li>
            <li>
              <strong>ChatGPT and the Gemini app</strong> can't connect yet, as
              they don't take keys.
            </li>
          </ul>
        </App>
      </div>

      <p className="muted">
        <strong>Stay safe:</strong> give each assistant its own key, so you can
        revoke one without the others. Never paste a key into a chat. Have the
        app ask you before it saves or moves anything.
      </p>
    </>
  );
}
