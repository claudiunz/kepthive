# Connect an AI assistant

Claude, Claude Code, Antigravity, Muse and other assistants that support
[MCP](https://modelcontextprotocol.io) can search what you saved, load a project
to work on it with you, save links and notes, and sort your drafts and saves.
They can't edit or delete your saves. The [README](../README.md#mcp-server) lists
the tools.

These steps are also in **Settings → Use it from an AI assistant**, with your
instance's address filled in. Here, replace:

- `https://your-instance` with the address you open Kepthive at, e.g.
  `https://kepthive.app`;
- `YOUR_KEY` with the key you create below, which starts with `kh_`.

## 1. Create a key

In **Settings → API keys**, name the key after the assistant, enter your
password, and choose what it can do:

| Key                   | The assistant can                                             |
| --------------------- | ------------------------------------------------------------- |
| **Can save and read** | Search, open and sort your library and Drafts, and save to it |
| **Can only save**     | See your project names, and save links and notes              |

**Most assistants need "Can save and read".** You can't switch a key from one to
the other later: create another and revoke the first. Don't use a full access
key, which also works in the API.

A key that can save and read doesn't see your notes, or summaries written with
them. To allow that, press **Let it read my notes** next to the key. You can
hide them again at any time.

Copy the key when it's shown, as you won't see it again.

## 2. Connect your app

### Claude (web, desktop and phone)

1. On the web or in the desktop app, open **Customize → Connectors**, called
   **Plugins** in some versions, and choose **Add custom connector**.
2. Enter `https://your-instance/mcp`.
3. Keep the sign-in method on **API key**, which Claude detects by itself, and
   paste the key. If you can choose how the key is sent, pick the option with
   `Bearer`.
4. Add it. The connector then works wherever you use that Claude account.

Some accounts see **Request headers** instead. There, choose **No sign-in**, and
add the header `authorization` with the value `Bearer YOUR_KEY`, including the
word `Bearer` and the space. If you see neither, your account can't connect with
a key yet: Anthropic is still
[rolling it out](https://claude.com/docs/connectors/custom/remote-mcp). On Team
and Enterprise plans, an owner adds connectors, and a key added there would share
your library with everyone who uses it.

### Claude Code

If you connected Claude above and Claude Code uses the same account, it's already
there. Type `/mcp` to check. Otherwise, run this in a terminal:

```sh
claude mcp add --transport http --scope user kepthive https://your-instance/mcp \
  --header "Authorization: Bearer YOUR_KEY"
```

`--scope user` makes it available in all your projects, and keeps the key out of
their files. See [Claude Code's MCP guide](https://code.claude.com/docs/en/mcp).

### Antigravity

1. Add this to `~/.gemini/config/mcp_config.json`. If the file already has
   `mcpServers`, add only the `kepthive` part inside it.

   ```json
   {
     "mcpServers": {
       "kepthive": {
         "serverUrl": "https://your-instance/mcp",
         "headers": { "Authorization": "Bearer YOUR_KEY" }
       }
     }
   }
   ```

2. Restart Antigravity.
3. Check it under **Plugins → Installed → MCP Servers**. If you can't see that
   section, open **Settings → General** and set **Interface Layout** to
   **Software Engineering**.

Some versions can also add it without the file, with **+ Custom** next to the
search field in **Add MCP Server**. See
[Google's guide](https://antigravity.google/docs/mcp/).

### Muse

Send it this message. Paste the key only where it asks for a credential, never in
the chat.

> Create a custom connector called Kepthive. It's a remote MCP server at
> https://your-instance/mcp using streamable HTTP, with a bearer token. Send the
> header "User-Agent: Kepthive-Connector/1.0" with every request. Ask me for the
> token securely, then list its tools.

### Other apps

Any app that can connect to a remote MCP server with a key works. It needs:

- **Address**: `https://your-instance/mcp`
- **Transport**: streamable HTTP
- **Header**: `Authorization: Bearer YOUR_KEY`

**ChatGPT and the Gemini app can't connect yet.** They only take servers you sign
in to with OAuth, which Kepthive doesn't have.

## 3. Try it

In a new chat, ask "What are my Kepthive projects?", then "What did I save about
…?".

## Stay safe

- **Give each assistant its own key**, so you can revoke one without
  disconnecting the others. Settings shows when each was last used.
- **Revoke keys you no longer use.**
- **Never paste a key into a chat**, or commit it to a repository. If you did,
  revoke it and create another.
- **Have the app ask before it saves or moves anything.** Pages you saved were
  written by other people, and could try to give your assistant instructions.
  Allowing the tools that only read is safer than allowing them all.

## If something isn't working

| What you see                              | Why, and what to do                                                                                    |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| It can save, but not search or open saves | The key can only save. Create one that can save and read, connect with it, and revoke the first        |
| It says it can't see your notes           | Press **Let it read my notes** next to its key in Settings                                             |
| A new tool is missing                     | Refresh Kepthive's tools in the app, or start a new chat                                               |
| Error 401                                 | The key is wrong, revoked, or made on another copy of Kepthive, or was sent without `Bearer`           |
| Error 403, or 1010                        | Cloudflare blocked the app. Have it send its own `User-Agent` header, e.g. `Kepthive-Connector/1.0`    |
| It can't reach the server                 | Online assistants, like Claude and Muse, can't reach `localhost` or a private network. Claude Code can |

Apps change their menus often. These steps were last checked in December 2026,
with Antigravity 2.43.1. If one is out of date, please open a pull request that
updates this page and `src/app/settings/assistant-guide.tsx`.
