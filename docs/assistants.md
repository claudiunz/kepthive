# Connect an AI assistant

ChatGPT, Claude, Claude Code, Gemini, Antigravity, Muse and other assistants that support
[MCP](https://modelcontextprotocol.io) can search what you saved, load a project
to work on it with you, save links and notes, and sort your drafts and saves.
They can't edit or delete your saves. The [README](../README.md#mcp-server) lists
the tools.

These steps are also in **Settings → Use it from an AI assistant**, with your
instance's address filled in. Here, replace:

- `https://your-instance` with the address you open Kepthive at, e.g.
  `https://kepthive.app`;
- `YOUR_KEY` with the key you create, if your app needs one, which starts with `kh_`.

There are two ways to connect, depending on the app:

| App                                                   | How                                     |
| ----------------------------------------------------- | --------------------------------------- |
| ChatGPT, Claude, Claude Code, the Gemini app          | [By signing in](#connect-by-signing-in) |
| Antigravity, Muse, and others that don't do the first | [With a key](#connect-with-a-key)       |

If an app can do both, sign in: there's no key to copy or leak.

## Connect by signing in

The app opens a Kepthive page. Sign in if you need to, check that the address is
the app's own, and choose what it can do:

| Choice                 | The assistant can                                                    |
| ---------------------- | -------------------------------------------------------------------- |
| **Save and read**      | Search, open and sort your library and Drafts, and save to it        |
| **Only save**          | See your project names, and save links and notes                     |
| **Also read my notes** | With the first, also see your notes, and summaries written with them |

It's then listed in **Settings → Use it from an AI assistant**, where you can show
or hide your notes, or disconnect it. To choose again between reading and only
saving, connect it again from the app.

An instance needs `https` for this, except on your own computer.

### ChatGPT

1. On the web, open [Plugins](https://chatgpt.com/plugins), press **Add** and
   choose **Add custom MCP server**.
2. Name it Kepthive, enter `https://your-instance/mcp` as the Server URL, and
   choose **OAuth**. If it asks how to register, keep what it suggests.
3. Tick **I understand and want to continue**, and press **Create as a plugin**.
4. Install it, and sign in to Kepthive when it asks.
5. In a new chat, type `@` and choose Kepthive.

Kepthive belongs to the ChatGPT account you added it with. If it's missing somewhere
else, such as the desktop app, check that you're signed in to the same account there.

It also works on ChatGPT's Free plan. If you can't see **Add custom MCP server**, it
may need developer mode, in ChatGPT's settings. In a workspace, an admin decides who
can add one. See
[OpenAI's guide](https://developers.openai.com/api/docs/guides/developer-mode).

### Claude (web, desktop and phone)

1. On the web or in the desktop app, open **Customize → Connectors**, called
   **Plugins** in some versions, and choose **Add custom connector**.
2. Enter `https://your-instance/mcp`. If it asks how to sign in, choose **OAuth**.
3. Press **Connect**. It then works wherever you use that Claude account.

On Team and Enterprise plans, an owner adds connectors, and each person then
connects their own Kepthive account. If you added Kepthive with a key before, it
keeps working.

### Claude Code

If you connected Claude above and Claude Code uses the same account, it's already
there. Type `/mcp` to check. Otherwise, run this in a terminal:

```sh
claude mcp add --transport http --scope user kepthive https://your-instance/mcp
```

Then type `/mcp` in Claude Code, choose kepthive and sign in. `--scope user` makes
it available in all your projects. See
[Claude Code's MCP guide](https://code.claude.com/docs/en/mcp).

### The Gemini app

Google is still rolling this out, so it depends on your account and country. Its
[help page](https://support.google.com/gemini/answer/17209137) says it's for adults
in the US, in English, with a personal Google account and History turned on, but it
has also worked outside the US. If you don't have it yet, you can use Gemini in
[Antigravity](#antigravity).

1. On a computer, open [Gemini](https://gemini.google.com), then **More → Customize
   → Connectors**, and press **+ Custom**. In some versions it's under **Settings →
   Connected Apps**.
2. Enter `https://your-instance/mcp` as the MCP Server URL, and press **Next**. Leave
   the additional settings alone.
3. Sign in to Kepthive when it asks. The page should show Google's address,
   `oauth-redirect.googleusercontent.com`.
4. Back in Gemini, press **Connect**.
5. In a new chat, type `@` and choose Kepthive. Google says it then works in the
   phone app too.

If it doesn't work for you, please
[open an issue](https://github.com/claudiunz/kepthive/issues).

## Connect with a key

### Create a key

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

## Try it

In a new chat, ask "What are my Kepthive projects?", then "What did I save about
…?".

## Stay safe

- **Only allow an app when you started connecting it yourself**, and go by the
  address on the page. An app can call itself anything.
- **Give each assistant that needs a key its own**, so you can revoke one without
  disconnecting the others. Settings shows when each was last used.
- **Disconnect assistants and revoke keys you no longer use.** They keep working
  after you change your password.
- **Never paste a key into a chat**, or commit it to a repository. If you did,
  revoke it and create another.
- **Have the app ask before it saves or moves anything.** Pages you saved were
  written by other people, and could try to give your assistant instructions.
  Allowing the tools that only read is safer than allowing them all.

## If something isn't working

| What you see                              | Why, and what to do                                                                                       |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| It can save, but not search or open saves | It was only allowed to save. Connect it again, or create another key, and choose save and read            |
| It says it can't see your notes           | Press **Let it read my notes** next to it, or its key, in Settings                                        |
| A new tool is missing                     | Refresh Kepthive's tools in the app, or start a new chat                                                  |
| It asks you to sign in again              | It was disconnected, or not used for 30 days. Sign in again                                               |
| It isn't a known app or client            | Remove Kepthive from the app, and add it again                                                            |
| Error 401                                 | The key is wrong, revoked, or made on another copy of Kepthive, or was sent without `Bearer`              |
| Error 403, or 1010                        | Cloudflare blocked the app. Have it send its own `User-Agent` header, e.g. `Kepthive-Connector/1.0`       |
| It can't reach the server                 | Online assistants, like ChatGPT and Claude, can't reach `localhost` or a private network. Claude Code can |

Apps change their menus often. These steps were last checked in December 2026,
with Antigravity 2.43.1. If one is out of date, please open a pull request that
updates this page and `src/app/settings/assistant-guide.tsx`.
