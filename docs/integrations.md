# Integrations

Kepthive stays in sync with the tools people already use to save things. Keep
saving where you like; Kepthive picks up what you choose to share, sends its
own saves back, and adds what those tools don't do: working out what a post is
about, reviews, and discovering what others kept.

Saving from AI assistants, and letting them read your library, works today, through the
[MCP server](../README.md#mcp-server). The rest is planned, except syncing to
the hub.

## Publish from Karakeep and Linkwarden

[Karakeep](https://karakeep.app) and [Linkwarden](https://linkwarden.app) are
open-source, self-hosted bookmark managers. Both have a REST API with a
personal token:

|       | Karakeep                                                    | Linkwarden                                              |
| ----- | ----------------------------------------------------------- | ------------------------------------------------------- |
| API   | `<server>/api/v1`, e.g. `GET /bookmarks`, `POST /bookmarks` | `<server>/api/v1`, e.g. `GET /links`, `POST /links`     |
| Token | Bearer API key from Settings → API Keys                     | Bearer access token                                     |
| Docs  | [API](https://docs.karakeep.app/api/karakeep-api)           | [API](https://docs.linkwarden.app/api/api-introduction) |

1. **Connect** in Settings: your server's address and a token. The token is
   stored encrypted. The address must be public (the same check as reading
   pages), so Kepthive never calls into a private network.
2. **Choose what to publish**: a Karakeep list or tag, or a Linkwarden
   collection or tag, e.g. `kepthive`. Nothing else is read, so private
   bookmarks stay private.
3. **Sync** pulls new bookmarks from it: each becomes a save on the shared item
   for its URL, keeping your tags and note. New links go through the page
   reader, and the AI if you have one. It runs when you click Sync, and later
   on a schedule (a Workers cron).
4. **Disconnect** deletes the token. Your saves stay in Kepthive.

Reading only needs a read token; sending (below) needs one that can create
bookmarks.

## The hub

Your own instance can copy your library to and from your account on the hub,
[kepthive.app](https://kepthive.app) (or `HUB_URL`). On the hub, create an API
key with full access in Settings. On your instance, paste it under **Sync with
kepthive.app**. There are two buttons:

- **Get everything from kepthive.app** copies what's in your account there.
- **Send everything to kepthive.app** copies what's here. **Sync** on a save
  sends just that one.

Both cover projects (with their description and instructions), saves (with their
status, note, tags, private summary and date), notes without a link, and drafts.
After the first time, only what changed is copied. Your instance always does the
asking, as the hub can't reach it.

- **Changed in both places**: the version changed last wins, for the whole save,
  note or project. A project's description or instructions are never replaced
  with nothing.
- **Deleted or dismissed**: that isn't copied, so it stays in the other place,
  and comes back if it's changed there.
- **Moved from Drafts to the library**: it leaves Drafts in the other place too.
- **Descriptions**: your instance uses the hub's, so it needn't read the page or
  run AI. The hub writes its own for links it hasn't seen, as items are shared.
- **Not copied**: links between a post and the things it mentions, what you
  shared publicly, who you follow, and your account's summary instructions.

## Never locked in

Saving tools close (Pocket and Omnivore both did), and nobody should lose their
library when that happens, whether it's the kepthive.app hub or your own
instance that goes away.

- **Send to Karakeep or Linkwarden.** With the same connection, send a project,
  some saves or everything to a Karakeep list or a Linkwarden collection, with
  title, tags and your note. It skips links that are already there and never
  deletes or changes anything.
- **Download everything** from Settings:
  - a browser bookmarks file (the Netscape HTML format that browsers and most
    bookmark tools import), with tags and notes;
  - JSON with every field: saves, notes, reviews, projects and summaries;
  - CSV for spreadsheets;
  - a project's references as BibTeX, RIS or CSL-JSON.
- **Through the API**: `GET /api/export?format=…`, so a script can back up a
  library on a schedule.
- **Self-host the same app.** Kepthive is AGPL and runs on any Postgres, so a
  JSON export can be imported into your own instance.
