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

## Connecting an instance to the hub

1. Create an account on kepthive.app and generate a **hub key** in settings.
2. Add it to your instance's `.env`:

   ```
   KEPTHIVE_HUB_URL=https://kepthive.app
   KEPTHIVE_HUB_KEY=khk_...
   ```

Without a key, the instance works fully on its own; it just has no public
directory.

## What is shared

Only what you mark as public, as a review on your kepthive.app account:

| Sent to the hub                              | Stays on your instance         |
| -------------------------------------------- | ------------------------------ |
| Tool: name, domain, summary, category, price | Private saves and their notes  |
| Your status, rating and review text          | Source links and screenshots   |
|                                              | Your AI keys and database      |

## Hub API

The hub key authenticates as your kepthive.app user, so a published review is
stored exactly like one written on kepthive.app: a public `save` for that user.

| Method   | Path                    | Description                                         |
| -------- | ----------------------- | --------------------------------------------------- |
| `PUT`    | `/api/reviews`          | Publish or update a review, with the tool's details |
| `DELETE` | `/api/reviews/{domain}` | Unpublish a review                                  |
| `GET`    | `/api/items?q=`         | Search public items (no key needed)                 |
| `GET`    | `/api/feed`             | Your Following feed from the hub                    |
| `GET`    | `/api/news/{category}`  | Public news for a category (no key needed)          |

Publishing is idempotent: one review per user per tool, keyed by the tool's
domain. The hub adds a tool it hasn't seen yet and never overwrites details of
a known tool, so instances can't rewrite shared data.

## Design rules

- **Same code everywhere.** The hub is not a fork or a separate service.
- **Private by default.** Nothing leaves an instance unless the user publishes
  it.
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
