# Architecture: instances and the hub

Kepthive is one codebase that runs in two roles.

- **Instance**: any Kepthive install. It has its own database, its own AI
  provider and its own URL. Your library, notes and private saves never leave
  it.
- **Hub**: the public directory at kepthive.com. It is an instance too, with
  public reviews from people who sign up there directly and from other
  instances that publish to it.

```
 your instance (your DB, your AI)            kepthive.com (hub)
 ┌──────────────────────────────┐            ┌──────────────────────┐
 │ library · private notes      │  publish   │ public tools         │
 │ save → AI extraction         │ ─────────▶ │ public reviews       │
 │                              │  search    │ search · new tools   │
 │                              │ ◀───────── │                      │
 └──────────────────────────────┘            └──────────────────────┘
```

## Connecting an instance to the hub

1. Create an account on kepthive.com and generate a **hub key** in settings.
2. Add it to your instance's `.env`:

   ```
   KEPTHIVE_HUB_URL=https://kepthive.com
   KEPTHIVE_HUB_KEY=khk_...
   ```

Without a key, the instance works fully on its own; it just has no public
directory.

## What is shared

Only what you mark as public, as a review on your kepthive.com account:

| Sent to the hub                              | Stays on your instance         |
| -------------------------------------------- | ------------------------------ |
| Tool: name, domain, summary, category, price | Private saves and their notes  |
| Your status, rating and review text          | Source links and screenshots   |
|                                              | Your AI keys and database      |

## Hub API

The hub key authenticates as your kepthive.com user, so a published review is
stored exactly like one written on kepthive.com: a public `save` for that user.

| Method   | Path                    | Description                                         |
| -------- | ----------------------- | --------------------------------------------------- |
| `PUT`    | `/api/reviews`          | Publish or update a review, with the tool's details |
| `DELETE` | `/api/reviews/{domain}` | Unpublish a review                                  |
| `GET`    | `/api/tools?q=`         | Search public tools (no key needed)                 |

Publishing is idempotent: one review per user per tool, keyed by the tool's
domain. The hub adds a tool it hasn't seen yet and never overwrites details of
a known tool, so instances can't rewrite shared data.

## Design rules

- **Same code everywhere.** The hub is not a fork or a separate service.
- **Private by default.** Nothing leaves an instance unless the user publishes
  it.
- **The hub does no AI work for instances.** Each instance extracts tools with
  its own provider and sends structured data.
- **Keys are per user and revocable.** Abuse is handled per account: rate
  limits, revoking keys, removing reviews.

## Apps

- **Web app (PWA)**: install it from any instance's URL.
- **Mobile app**: asks for a server on first launch, either kepthive.com or
  your own instance URL, then signs in with a token (`Authorization: Bearer`).
