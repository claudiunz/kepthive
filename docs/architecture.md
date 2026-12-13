# Architecture: instances and the hub

Kepthive is one codebase that runs in two roles.

- **Instance**: any Kepthive install. It has its own database, its own AI
  provider and its own URL. Your library, notes and private saves never leave
  it.
- **Hub**: the public directory at kepthive.app (kepthive.com is the project
  site: what Kepthive is, how to use it, and links to the code). It is an instance too, with
  public reviews from people who sign up there directly and from other
  instances that publish to it.

```
 your instance (your DB, your AI)            kepthive.app (hub)
 ┌──────────────────────────────┐            ┌──────────────────────┐
 │ library · private notes      │  publish   │ public tools         │
 │ save → AI extraction         │ ─────────▶ │ public reviews       │
 │                              │  search    │ search · new tools   │
 │                              │ ◀───────── │                      │
 └──────────────────────────────┘            └──────────────────────┘
```

There is one hub. A self-hosted instance is your private library, connected to
it: you keep your data and your AI on your own server, and the community, with
public picks, reviews, follows and feeds, lives at kepthive.app. An instance
knows it is the hub when its own address (`BETTER_AUTH_URL`) is the hub's
address (`HUB_URL`, `https://kepthive.app` by default).

## Connecting an instance to the hub

1. Create an account on kepthive.app and create an **API key** in Settings.
2. On your instance, paste it in Settings under **Sync to kepthive.app**.

Without a connection the instance works fully on its own for your library. Its
home page points to the hub, and sharing publicly asks you to connect first.

## What is shared

| Sent to the hub                                | Stays on your instance           |
| ---------------------------------------------- | -------------------------------- |
| What you share publicly: picks, reviews, tips and guides, with the item's details | Your AI keys and database |
| Your saves, only when you sync them: status, note, tags, project and private summary | Saves you don't sync, source screenshots |

## Hub API

An API key authenticates as your kepthive.app user, so a share from an
instance is stored exactly like one made on kepthive.app.

| Method   | Path                      | Description                                        |
| -------- | ------------------------- | -------------------------------------------------- |
| `POST`   | `/api/contributions`      | Share a pick, review, tip or guide, with the item  |
| `DELETE` | `/api/contributions/{id}` | Delete a share                                     |
| `POST`   | `/api/saves/import`       | Sync saves, as they are                            |
| `GET`    | `/api/saves/import`       | Check a key: who it belongs to                     |
| `GET`    | `/api/items?q=`           | Search public items                                |
| `GET`    | `/api/news/{category}`    | Public news for a category                         |

The instance keeps a copy of each share with its hub id, so you can see and
delete it from your instance. Picks and reviews are one per user per item, so
sharing again updates them. The hub adds an item it hasn't seen yet and never
overwrites details of a known one, so instances can't rewrite shared data.

## Design rules

- **Same code everywhere.** The hub is not a fork or a separate service.
- **Private by default.** Nothing leaves an instance unless the user shares
  or syncs it.
- **The hub does no AI work for instances.** Each instance extracts details with
  its own provider and sends structured data.
- **Keys are per user and revocable.** Abuse is handled per account: rate
  limits, revoking keys, removing reviews.

## Integrations

Integrations change fast, so none of them is part of the core. The core is the
service layer (`src/lib`) and the HTTP API. Each integration is a small,
optional adapter in `src/integrations/<name>/` that only uses `src/lib`, so
adding, replacing or removing one doesn't touch the rest of the app.

Planned adapters, roughly in order:

| Adapter          | What it gives you                                                      |
| ---------------- | ---------------------------------------------------------------------- |
| Markdown export  | Your saves as a folder of `.md` files: an LLM-readable knowledge base or agent memory, also usable in Obsidian |
| MCP server       | Claude, ChatGPT and agents can search and save to your Kepthive       |
| Feeds            | RSS / JSON feed of a public collection                                 |
| Webhooks         | Notify other apps (Zapier, n8n, your scripts) when you save something  |

Other agent protocols can be added the same way as they appear.

## Apps

- **Web app (PWA)**: install it from any instance's URL.
- **Mobile app**: asks for a server on first launch, either kepthive.app or
  your own instance URL, then signs in with a token (`Authorization: Bearer`).
