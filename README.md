# Kepthive

**What people actually kept.**

Kepthive is two things that help each other:

- **Your honey**: everything you save. Keep anything you find, from posts,
  reels, pages, papers and tools, and organise it your way, in jars: one for a
  trip, a paper or a project. Private by default.
- **The hive** at [kepthive.app](https://kepthive.app): where bees, the people
  here, follow each other and share their honey. It shows what real people kept,
  picked and reviewed, for anything on the internet, not just one kind of thing.
  When you save something, it shows what others kept alongside it, so your
  jars grow from the community's finds too.

- **Save from anywhere**: a link, a caption, or a screenshot, from your
  honey, a one-click bookmarklet (in Settings), or your old bookmarks.
- **Nectar**: your drafts. Drop links now, a whole window of tabs at once if you like, or a
  note without a link, and sort them later: turn each one into honey, in a
  jar if you like, or dismiss it. Download them all as one Markdown file, e.g. for an
  AI on your computer.
- **Cells**: topics, such as Food & drink. What bees share goes in up to three, and
  you can follow one to see what's new.
- **One page per thing**: five reels about the same tool become one item with
  five reviews, not five bookmarks.
- **Download**: a jar, or all your honey, as one Markdown file.
- **Careful with links**: a link on a site reported for malware or phishing
  waits in your nectar with a warning, unopened, and can't be shared. On
  kepthive.app, sites for adults can't be saved or shared at all.
- **AI optional**: without it, saves are built from the page itself. With it,
  bring your own: Anthropic, OpenAI, Gemini, Vercel AI Gateway, or any
  OpenAI-compatible API (Ollama, OpenRouter, Cloudflare AI Gateway). Use one
  model for everything, or a different one per task (see `.env.example`).
- **Self-hostable**: run it with your own database, AI provider and URL.
- **Connected**: share to the hive on [kepthive.app](https://kepthive.app)
  and see what others kept, from your own instance too.
  See [docs/architecture.md](docs/architecture.md).

## Mission

People find useful things everywhere, in reels, posts, threads and papers, and
lose them in a dozen saved tabs. Kepthive is where you keep what's worth
keeping, and where everyone's keeps add up: what people actually tried, kept
or dropped, and why.

- **Stays in sync with the tools you already use.** Keep saving in Karakeep or
  Linkwarden; Kepthive syncs with them both ways, so you never have to choose.
  See [docs/integrations.md](docs/integrations.md).
- **Helps you save better**: it reads the page and works out what a post is
  about, such as the tools in a reel, with or without AI.
- **Helps you discover what to save next**, from what people you follow kept
  and from what fits your jars.
- **Yours to run and to leave**: open source, self-hostable, and everything
  can be exported.

## Stack

Next.js (App Router) · Postgres + Drizzle · Better Auth · AI SDK · Tailwind ·
Biome

## Getting started

Requirements: Node 24+, pnpm, Docker (or your own Postgres 13+).

```bash
pnpm install
cp .env.example .env    # then set BETTER_AUTH_SECRET, and an AI key or AI_PROVIDER=none
docker compose up -d db
pnpm db:migrate
pnpm dev
```

Open http://localhost:3000.

## Self-hosting

Your own Kepthive is your private honey: your database, your AI provider,
your server. The community is in one place, the hub at
[kepthive.app](https://kepthive.app). Connect your account there in Settings
to share publicly and sync your saves; there's no separate public directory per
instance. See [docs/architecture.md](docs/architecture.md).

### Docker

```bash
cp .env.example .env    # set BETTER_AUTH_SECRET, BETTER_AUTH_URL and an AI key (optional)
docker compose up -d
```

This starts Postgres, runs the migrations, and serves the app on port 3000.

### Cloudflare Workers

The app runs on Workers with [OpenNext][opennext]. Cloudflare doesn't host
Postgres, so use any Postgres 13+ (for example [Neon][neon], which has a free
plan) and connect it through [Hyperdrive][hyperdrive], which pools connections
near the database.

1. Create a Postgres database and copy its **direct** (not pooled)
   connection string.
2. Run the migrations against it:

   ```bash
   DATABASE_URL="postgres://..." pnpm db:migrate
   ```

3. Sign in to Cloudflare and create the Hyperdrive config. Put the id it prints
   in `wrangler.jsonc`, and your worker's name in `name` and `services`:

   ```bash
   pnpm wrangler login
   pnpm wrangler hyperdrive create kepthive-db --caching-disabled --connection-string="postgres://..."
   ```

   Keep `--caching-disabled`. By default Hyperdrive answers a repeated query from
   its cache for a minute, so what was just saved can look missing: turning on
   two-factor sign-in fails, and a signed-out session can keep working. To fix a
   config made without it, run
   `pnpm wrangler hyperdrive update <id> --caching-disabled`.

4. Set the secrets, then deploy:

   ```bash
   pnpm wrangler secret put BETTER_AUTH_SECRET   # e.g. from: openssl rand -base64 32
   pnpm wrangler secret put BETTER_AUTH_URL      # your app's URL
   pnpm wrangler secret put ANTHROPIC_API_KEY    # or another provider's key
   pnpm run deploy
   ```

The first deploy prints your `*.workers.dev` URL. To use your own domain, add
it under the worker's **Domains & Routes** in the Cloudflare dashboard, then
update `BETTER_AUTH_URL`.

To try the Workers build locally, copy `.dev.vars.example` to `.dev.vars` and
run:

```bash
CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE="$DATABASE_URL" pnpm preview --host localhost:8787
```

Without `--host`, the preview answers as the domain in `wrangler.jsonc`, and
signing in fails.

To deploy on every push to `main`, connect the repository in the worker's
**Settings → Builds** in the Cloudflare dashboard, with:

- **Build command**: `pnpm db:migrate && pnpm opennextjs-cloudflare build`
- **Deploy command**: `pnpm opennextjs-cloudflare deploy`
- **Build variables**: `DATABASE_URL` (your database's direct URL, as a
  secret, for migrations) and `CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE`
  (any Postgres URL; the build only needs it to be set)
- **Non-production branch builds**: off. The build command migrates the
  database, so a branch build would change production's schema before the
  pull request is merged. CI checks pull requests instead.

#### Backups

[`backup/`](backup) is a small worker of its own that copies the whole database every
night to [R2][r2], Cloudflare's file storage. The free allowance of 10 GB is plenty. It
has no web address, and the app can't reach the backups.

To turn it on, put your Hyperdrive id in `backup/wrangler.jsonc`, then:

```bash
pnpm wrangler r2 bucket create kepthive-backups
pnpm wrangler r2 bucket lifecycle add kepthive-backups expire --expire-days 6
pnpm wrangler deploy --config backup/wrangler.jsonc
```

The second command deletes backups after 6 days. That can take R2 another day, so nothing is
kept for more than about 7. To choose where in the world they're kept, add `--location` to the
first.

A backup has everything in it, such as private notes and email addresses. Keep the bucket
private, and delete the copies you download.

To restore one:

1. Create an empty database, and run the migrations against it:

   ```bash
   DATABASE_URL="postgres://..." pnpm db:migrate
   ```

2. Download the backup of the day you want, and load it. It replaces everything in
   the database's tables, or changes nothing if it fails:

   ```bash
   pnpm wrangler r2 object get kepthive-backups/2026-12-31.sql.gz --remote --file backup.sql.gz
   gunzip -c backup.sql.gz | psql "postgres://..." -v ON_ERROR_STOP=1
   ```

3. Point the app at the new database:

   ```bash
   pnpm wrangler hyperdrive update <id> --connection-string="postgres://..."
   ```

   If pushes to `main` deploy the app, change `DATABASE_URL` in its build variables too.

Try it once before you need it, with steps 1 and 2.

#### Editing the AI prompts

The wording of the AI prompts can be changed without a deploy. In the
Cloudflare dashboard, open **Storage & databases → Workers KV**, then
`kepthive-prompts` (created by the first deploy, bound to the worker as
`PROMPTS`), and add an entry with one of these keys:

| Key       | Wording for                                                   |
| --------- | ------------------------------------------------------------- |
| `extract` | Describing a saved link, text or screenshot                   |
| `summary` | What a private summary looks like, for new saves and rewrites |
| `suggest` | Suggesting instructions from what someone saved               |

Start from the defaults in [`src/lib/prompts.ts`](src/lib/prompts.ts). Edits
take about a minute to reach everywhere. Delete an entry to go back to the
default. Summaries are cut at 2,000 characters whatever the prompt says.

To try a prompt in `pnpm preview` first, store it locally:

```bash
pnpm wrangler kv key put --binding PROMPTS --local summary "Three short bullet points"
```

[opennext]: https://opennext.js.org/cloudflare
[neon]: https://neon.com
[hyperdrive]: https://developers.cloudflare.com/hyperdrive/
[r2]: https://developers.cloudflare.com/r2/

## API

The web app and the API share the same logic in `src/lib`. Authenticate with
an API key with full access from Settings, sent as `Authorization: Bearer kh_…`.
Keys with less access, for AI assistants, work with the
[MCP server](#mcp-server) and nothing else. Keys are stored
only as a hash, shown once when created, and can be revoked at any time. The
session cookie also works, as does the token from the `set-auth-token` header
returned by `POST /api/auth/sign-in/email`. For an account with
[two-factor sign-in](#two-factor-sign-in), that answers `twoFactorRedirect` and a
cookie instead: send the cookie back with a code, as `{"code": "123456"}` to
`POST /api/auth/two-factor/verify-totp`, to get the token.

```sh
curl -H "Authorization: Bearer $KEPTHIVE_KEY" -F url=https://example.com \
  https://your-instance/api/saves
```

To save from other apps without a key, open
`/save?url=…&title=…&text=…` on your instance. It shows the link ready to save
and asks you to sign in first if needed. Nothing is saved until you press
Save, or Add to nectar to sort it later. The bookmarklet uses it, and so can a share sheet or a shortcut: if
there's no `url`, the first link in `text` is used. Text without a link can go to
your nectar as a note.

| Method | Path                    | Description                                                                                                                                |
| ------ | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `POST` | `/api/saves`            | Save anything. Multipart form: `url`, `text` and/or `image`, optional `project`, `category`, `tags`                                        |
| `GET`  | `/api/saves?project=`   | Your honey: everything, `general`, or a jar's slug                                                                                         |
| `GET`  | `/api/library?project=` | The same as one Markdown file, with your notes and summaries: everything, `general`, or a jar's slug                                       |
| `GET`  | `/api/drafts`           | Your nectar, links and full notes, as one Markdown file                                                                                    |
| `POST` | `/api/saves/import`     | Add or update saves as they are, with no AI. JSON: `{ "saves": [record, …] }`, up to 100                                                   |
| `GET`  | `/api/saves/import`     | Who the key belongs to                                                                                                                     |
| `POST` | `/api/imports`          | Import a file of links: browser bookmarks (HTML), or a Pocket, Raindrop or Karakeep export. Multipart: `file`, up to 10 MB and 5,000 links |
| `POST` | `/api/imports/describe` | Describe a few imported links now. Returns `{ described, left, limited }`                                                                  |
| `GET`  | `/api/items?q=`         | Search items people shared publicly                                                                                                        |
| `POST` | `/api/related`          | What people shared alongside some links: `{ urls: [...] }`                                                                                 |
| `GET`  | `/api/feed`             | Your Following feed                                                                                                                        |
| `GET`  | `/api/news/{category}`  | Public news for a cell, e.g. `/api/news/tech/ai`                                                                                           |
| `*`    | `/api/auth/*`           | Sign up, sign in, sign out ([Better Auth][better-auth])                                                                                    |

### MCP server

AI assistants that support [MCP][mcp], such as ChatGPT or Claude, can use your honey as
their memory, and save links for you, at `https://your-instance/mcp` (streamable
HTTP). Most connect by signing in: a Kepthive page asks you what the assistant may
do, and Settings lists those you allowed. Others use an API key as the bearer
token, each its own.
**[Connect an AI assistant](docs/assistants.md)** has the steps for each app, and
Settings shows them with your instance's address.

The assistant should send its own `User-Agent` header, as Cloudflare blocks some
scripts' default one (error 1010). An online assistant can't reach `localhost`.

| Tool            | What it does                                                                                |
| --------------- | ------------------------------------------------------------------------------------------- |
| `save_link`     | Saves a link with what it's about, to a jar or nectar. Useful for posts Kepthive can't open |
| `save_note`     | Saves a note without a link, to a jar or nectar                                             |
| `list_projects` | The names of your jars                                                                      |

An assistant that can only save gets just those. One that can save and read also gets:

| Tool             | What it does                                                                                        |
| ---------------- | --------------------------------------------------------------------------------------------------- |
| `search_library` | Finds saves by words in the title, summary, tags, authors, site, category and jar, best match first |
| `open_save`      | One save in full: link, details, summary and what it mentions                                       |
| `open_project`   | A jar's description and instructions, and its newest 100 saves                                      |
| `list_drafts`    | What's waiting in nectar, up to 100 at a time, and how many there are                               |
| `move_drafts`    | Moves up to 100 drafts at once to a jar                                                             |
| `move_saves`     | Moves up to 100 saves and notes at once to another jar                                              |

**Your notes stay out of it** until you press **Let it read my notes** next to
the assistant, or its key, in Settings, or tick **Also read my notes** as you
connect it. Until then the assistant doesn't get, or find anything by,
notes on saves and nectar, notes without a link, or the private summary of a save
that has a note, as that may repeat it. A key with full access also works here,
without your notes, though it can read them through the API.

It can move your saves between jars, but not edit or delete them. Saving a
link again adds the new details to your note, and moves it if another jar is
given.

Drafts moved with `move_drafts` are filed at once and described later, like imported
links, so sorting hundreds is quick. New links count towards
`LIMIT_SYNCED_PER_DAY`. Dangerous links stay in your nectar for you to decide.

[mcp]: https://modelcontextprotocol.io
[better-auth]: https://www.better-auth.com/docs

### Dangerous links

Before opening a link, Kepthive asks [Cloudflare's 1.1.1.1 for
Families][families] whether its site is known for malware or phishing. Cloudflare
gets the site's name, such as `example.com`, not the full link or who saved it.
Private names, such as `nas.local`, are never sent.

It works by whole site, so it can miss one bad page on a good site, and no list
has every bad site. Reports can also be wrong: **Move to honey anyway** saves the link
without opening it. To use another service or turn this off, set
`SITE_FILTER_URL` (see `.env.example`). How it works is in
[docs/architecture.md](docs/architecture.md#dangerous-links).

If you spot a bad link that isn't on the list, press **Report this link**, at the
bottom of its page, and say what's wrong with it. You get a notice on it and can't
share the link. If it's public, a moderator reviews it and can block it for everyone.

### Sites for adults

People from 16 can use kepthive.app, so links to sites for adults can't be saved or
shared there. The same Cloudflare service knows many of them, but only as whole sites.
A single page is refused when it labels itself as for adults. Many don't, such as posts
on Reddit: report those, and a moderator can block the single link. When the list or a
label is wrong about a site, a moderator can allow it at `/admin/reports`.

Moderators can also block any site there by typing its name, such as `reddit.com`.
Nothing on it can then be saved, shared or synced from another Kepthive.

On your own Kepthive this is off. To turn it on, set `ADULT_FILTER_URL` (see
`.env.example`). How it works is in
[docs/architecture.md](docs/architecture.md#sites-for-adults).

[families]: https://developers.cloudflare.com/1.1.1.1/setup/#1111-for-families

### Passwords

**Forgot password?** on the sign-in page emails a link to set a new password. It
works once, for an hour, and signs the account out everywhere. API keys and
connected assistants keep working: remove those you don't recognise in Settings.
Only if the account's email was never [confirmed](#confirming-an-email) are they
removed, as someone else may have made them.

To send the emails, set up a domain with one of these, then set `EMAIL_FROM` to an
address on it and the keys below (see `.env.example`):

- **[Cloudflare Email Service][cloudflare-email]**, with the Workers Paid plan. In the
  dashboard, open **Compute → Email Service → Email Sending** and onboard the
  domain. Create an API token with only the **Email Sending: Edit** permission.
  Set `CLOUDFLARE_EMAIL_TOKEN` to it, and `CLOUDFLARE_EMAIL_ACCOUNT_ID` to that
  account's id. It can be another account than the one Kepthive runs in.
- **[Resend][resend]**, which has a free plan. Add the domain, create an API key
  with **Sending access** only, and set `RESEND_API_KEY` to it.

On Workers, `EMAIL_FROM` is in `wrangler.jsonc`, and the others are secrets:
`pnpm wrangler secret put <NAME>`.

Without email, make the link yourself. This prints the part to add to your
Kepthive's address, or nothing if no account has that email:

```bash
docker compose exec db psql -U kepthive -qtc "insert into verification (id, identifier, value, expires_at) select gen_random_uuid(), 'reset-password:' || gen_random_uuid(), id, now() at time zone 'utc' + interval '1 hour' from \"user\" where email = 'you@example.com' returning replace(identifier, 'reset-password:', '/sign-in/reset?token=')"
```

### Confirming an email

Once emails are set up as above, a new account gets a link to confirm its email.
Until that's used, the account is private: it can save, but not share, vote, follow,
suggest a cell, create an API key, connect an assistant or turn on two-factor
sign-in. This also goes for accounts from before. They keep what they have, and
ask for a link at the top of any page. Without emails, nothing has to be confirmed.

If someone else signed up with your email, use **Forgot password?**. The account is
yours from then on, and they're signed out of it.

### Profile

People change their name, username, email and password on their own **Profile**
page. A new email or password needs the current password. A new email is confirmed
with a link sent to it, once emails are set up as above. Without them it changes
straight away.

They can also delete their account there, with their password, and a code if they
use two-factor sign-in. That deletes everything they saved, wrote and shared at
once, and can't be undone. The records of links stay, as everyone who saves a link
shares its record. So do the records of what the AI cost and of paid months, without
who they were for. Backups you make keep deleted accounts until they expire.

Guessing is limited everywhere a password is asked for: 20 wrong ones from one
network in 15 minutes, and 100 for one account in an hour. Someone else can use
up the second for your account, but **Forgot password?** clears it.

### Two-factor sign-in

Turn it on in Settings, and signing in needs a code from an authenticator app
after your password. It's off until you do, and each person decides for their
own account. You get ten backup codes, each good for one sign-in without your
phone.

- **Setting a new password doesn't turn it off**, so someone who gets into your
  email still can't sign in.
- **API keys and connected assistants don't need a code**, so adding one asks for
  your password, unless you just signed in to connect an assistant. Remove those
  you no longer use in Settings.
- **Turning it off, or getting new backup codes, needs your password and a code**,
  from the app or a backup code. So keep the backup codes somewhere safe.
- **Keep the same `BETTER_AUTH_SECRET`.** It encrypts what the codes are checked
  against, so with another one nobody's codes work.

If someone lost both their phone and their backup codes, make sure it's them, then
turn it off for them:

```bash
docker compose exec db psql -U kepthive -c "with gone as (delete from two_factor where user_id = (select id from \"user\" where email = 'you@example.com')) update \"user\" set two_factor_enabled = false where email = 'you@example.com'"
```

[cloudflare-email]: https://developers.cloudflare.com/email-service/
[resend]: https://resend.com

### Admins

Admins and moderators review reported links and cell suggestions at
`/admin`. Links that are only in someone's private honey never show there. To
make someone an admin:

```bash
docker compose exec db psql -U kepthive -c "update \"user\" set role = 'admin' where email = 'you@example.com'"
```

### Terms and privacy policy

If other people use your Kepthive, you may need to give them your own terms and privacy
policy. Put them on a site of yours, and set `TERMS_URL` and `PRIVACY_URL` to their full
addresses. They're then linked at the bottom of every page and where people create an account.
Without them, nothing is shown. On Workers, set them with `pnpm wrangler secret put <NAME>`,
so they stay out of the code that others copy.

### Paid AI

On your own Kepthive everyone can use the AI, and it isn't limited. If other people use
yours, you can keep the AI for those who pay for it by the month:

| Setting                             | What it does                                                                                    |
| ----------------------------------- | ----------------------------------------------------------------------------------------------- |
| `AI_PRICE_INPUT`, `AI_PRICE_OUTPUT` | What your model costs, in dollars per million tokens                                            |
| `AI_PLAN_BUDGET`                    | Dollars of AI in a paid month. The AI then only runs for accounts with a paid month, and admins |

People see it as pollen: 10,000 pollen is $1 of what the AI really costs, so `4` gives
them 40,000 a month. Each call takes what it cost, worked out from its tokens and your
prices. A month starts on the day it's paid for, and what's left at the end doesn't carry
over. Without pollen only the AI stops: links are filled in from their page, and people
can still connect their own AI assistant.

Kepthive doesn't take payments. Admins can give an account a month at `/admin/ai`, where
they also see what the AI was used for, in tokens and dollars. Anyone who has AI can turn
it off for their own account in Settings. How it works is in
[docs/architecture.md](docs/architecture.md#paid-ai).

## Project structure

```
src/
  app/            pages, server actions and API routes
  components/     shared UI
  db/             Drizzle schema and client (auth-schema.ts is generated)
  lib/
    ai.ts         provider setup and tool extraction
    prompts.ts    AI prompt wording, editable on Cloudflare
    auth.ts       Better Auth config
    saves.ts      saving and reviewing tools
    tools.ts      public directory queries
drizzle/          SQL migrations
backup/           nightly database backup, for Cloudflare
```

## Development

```bash
pnpm lint          # Biome lint + format check
pnpm format        # fix formatting and imports
pnpm typecheck
pnpm test          # needs no database
pnpm db:generate   # after changing src/db/schema.ts
pnpm db:migrate
```

## Roadmap

- Save anything, not just tools ([data model](docs/data-model.md))
- Jars: keep research separate from the rest of your honey
- Follow bees and cells, with a Following feed and cell news
- Daily digest and notifications
- Suggest cells, approved by admins
- Publish to and search the kepthive.app hub from any instance (hub keys)
- Export a jar's references (BibTeX, RIS, CSL-JSON)
- Find more for a jar: AI suggestions from Kepthive, academic APIs and the web, based on what you saved
- Publish from Karakeep and Linkwarden, and send saves back ([integrations](docs/integrations.md))
- Never locked in: download your honey as a bookmarks file, JSON or CSV
- Collections you can share or make public
- Share sheet: PWA share target (Android) and an Apple Shortcut (iOS)
- Mobile app (Expo) on the same API

## Contributing

Bug reports, ideas and pull requests are welcome. See
[CONTRIBUTING.md](CONTRIBUTING.md).

## License

[AGPL-3.0](LICENSE). You can use, change and self-host Kepthive freely. If you
run a modified version as a service for others, you must share your changes
under the same license.

The license covers the code, not the name. See [TRADEMARKS.md](TRADEMARKS.md)
for how you can use "Kepthive" and its logo.
