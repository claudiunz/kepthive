# Integrations

Kepthive stays in sync with the tools people already use to save things. Keep
saving where you like; Kepthive picks up what you choose to share, sends its
own saves back, and adds what those tools don't do: working out what a post is
about, reviews, and discovering what others kept.

Saving from AI assistants works today, through the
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

Your own instance can sync your saves to your account on the hub,
[kepthive.app](https://kepthive.app) (or `HUB_URL`). On the hub, create an API
key in Settings. On your instance, paste it under **Sync to kepthive.app**. Then
use **Sync** on a save, or **Sync all changes** in Settings.

Saves arrive as they are: title, description, category, status, note, tags,
project and private summary. The hub reads no page and runs no AI. An item it
already knows keeps its own description. Syncing again updates the status, note,
tags and project there; it never deletes anything.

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
