# Kepthive

**The tools people actually kept.**

Save the AI tools you find in Facebook posts, reels and anywhere else. Kepthive
works out which tool a post is about, adds it to your library, and lets you
share an honest review. Public reviews build a searchable directory of tools
real people tried.

- **Save from anywhere**: a link, a caption, or a screenshot.
- **One page per tool**: five reels about the same tool become one tool with
  five reviews, not five bookmarks.
- **Bring your own AI**: Anthropic, OpenAI, Vercel AI Gateway, or any
  OpenAI-compatible API (Ollama, OpenRouter, Cloudflare AI Gateway).
- **Self-hostable**: run it with your own database, AI provider and URL.
- **Connected**: publish reviews to the public directory on
  [kepthive.com](https://kepthive.com) and search it from your own instance.
  See [docs/architecture.md](docs/architecture.md).

## Stack

Next.js (App Router) · Postgres + Drizzle · Better Auth · AI SDK · Tailwind ·
Biome

## Getting started

Requirements: Node 24+, pnpm, Docker (or your own Postgres 18+).

```bash
pnpm install
cp .env.example .env    # then set BETTER_AUTH_SECRET and an AI key
docker compose up -d db
pnpm db:migrate
pnpm dev
```

Open http://localhost:3000.

## Self-hosting

```bash
cp .env.example .env    # set BETTER_AUTH_SECRET, BETTER_AUTH_URL and an AI key
docker compose up -d
```

This starts Postgres, runs the migrations, and serves the app on port 3000.

## API

The web app and the API share the same logic in `src/lib`. Authenticate with
the session cookie, or with the token from the `set-auth-token` header returned
by `POST /api/auth/sign-in/email` (`Authorization: Bearer <token>`).

| Method | Path                    | Description                                                      |
| ------ | ----------------------- | ---------------------------------------------------------------- |
| `POST` | `/api/saves`            | Save anything. Multipart form: `url`, `text` and/or `image`, optional `project` |
| `GET`  | `/api/saves?project=`   | Your library: everything, `general`, or a project slug           |
| `GET`  | `/api/items?q=`         | Search items people shared publicly                              |
| `GET`  | `/api/feed`             | Your Following feed                                              |
| `GET`  | `/api/news/{category}`  | Public news for a category, e.g. `/api/news/tech/ai-tools`       |
| `*`    | `/api/auth/*`           | Sign up, sign in, sign out ([Better Auth][better-auth])          |

[better-auth]: https://www.better-auth.com/docs

### Admins

Admins and moderators review category suggestions at `/admin/categories`. To
make someone an admin:

```bash
docker compose exec db psql -U kepthive -c "update \"user\" set role = 'admin' where email = 'you@example.com'"
```

## Project structure

```
src/
  app/            pages, server actions and API routes
  components/     shared UI
  db/             Drizzle schema and client (auth-schema.ts is generated)
  lib/
    ai.ts         provider setup and tool extraction
    auth.ts       Better Auth config
    saves.ts      saving and reviewing tools
    tools.ts      public directory queries
drizzle/          SQL migrations
```

## Development

```bash
pnpm lint          # Biome lint + format check
pnpm format        # fix formatting and imports
pnpm typecheck
pnpm db:generate   # after changing src/db/schema.ts
pnpm db:migrate
```

## Roadmap

- Save anything, not just tools ([data model](docs/data-model.md))
- Projects: keep research separate from your general library
- Follow hives and categories, with a Following feed and category news
- Daily digest and notifications
- Suggest categories, approved by admins
- Publish to and search the kepthive.com hub from any instance (hub keys)
- Export a project's references (BibTeX, RIS, CSL-JSON)
- Find more for a project: AI suggestions from Kepthive, academic APIs and the web, based on what you saved
- Collections you can share or make public
- Share sheet: PWA share target (Android) and an Apple Shortcut (iOS)
- Mobile app (Expo) on the same API
- Deploy to Cloudflare Workers

## Contributing

Bug reports, ideas and pull requests are welcome. See
[CONTRIBUTING.md](CONTRIBUTING.md).

## License

[AGPL-3.0](LICENSE). You can use, change and self-host Kepthive freely. If you
run a modified version as a service for others, you must share your changes
under the same license.


