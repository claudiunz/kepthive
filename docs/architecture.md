# Architecture: your library and the hive

Kepthive has two sides with separate jobs. Keep them apart: a change to one
should never make the other harder to use.

## Names on screen and in the code

The app speaks of a hive. The code, the database, the API and the assistant tools
keep plain names, because other apps rely on them, and so do these docs.

| On screen | What it is                                                | In the code and these docs            |
| --------- | --------------------------------------------------------- | ------------------------------------- |
| Hive      | The public place where people follow each other and share | hive, or hub for the instance it's on |
| Bee       | A person with an account                                  | `user`, person                        |
| Honey     | What someone saved, private until they share some         | library, `save`                       |
| Jar       | A private group of saves, for a trip or a paper           | `project`                             |
| Cell      | A topic that public items are filed under                 | topic, `category`                     |
| Pollen    | What's left of the AI in a paid month                     | balance, millionths of a dollar       |
| Nectar    | Drafts: links and notes waiting to be sorted              | `draft`, `inbox_link`                 |

People **get in** (sign in), **fly out** (sign out) and **become a bee** (create an
account). Those buttons also say the plain words in their `aria-label`, for screen
readers and password managers.

Explain a hive name in plain words where someone first meets it. Use only plain
words where a mistake would matter: form fields, passwords, deleting, errors.

## Library and hive

|                   | Your library                                                                    | The hive                                                                                  |
| ----------------- | ------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| **For**           | Saving what you visit and research, finding it again, organising it per project | A shared map of what real people actually use and recommend, for anything on the internet |
| **Where**         | Any instance: kepthive.app or self-hosted                                       | Only on kepthive.app                                                                      |
| **Organised by**  | You: projects, tags, notes, status. No curation, no approval                    | Curated topics owned by the hub, set by the AI and by what people share                   |
| **Search**        | Your saves, notes and summaries                                                 | Public items, ranked by real use: how many people kept, picked and reviewed them          |
| **Grows through** | Integrations: save from any platform, import from other tools, export anywhere  | Sharing: picks, reviews, tips and guides                                                  |
| **Visible to**    | Only you                                                                        | Everyone                                                                                  |

**The hive is what makes the library more useful.** When you save
something, Kepthive shows what the community kept alongside it: other tools for
the same job, papers cited with it, places people paired with it. A project
grows from the links you found to the ones people like you found too. That is
the reason to share, and the difference from directories that list only one
kind of thing (AI tools, say) or rank by who pays: Kepthive covers anything on
the internet, ranked by what real people kept.

### Only deliberate actions cross

- **Sharing** a pick, review, tip or guide publishes it, with the topics you
  suggest for the item. It's the main way things enter the hive.
- **Syncing** copies your library and drafts between your instance and your own
  account on kepthive.app, when you press a button. They stay private there.
- Nothing else crosses. Your notes, tags, projects and private summaries never
  become public, and your library is never organised by the hive's topics.

### What others kept

On an item, or a whole project, **See what others kept** lists what people
shared alongside it: first what the people who shared your items also shared,
then what's popular in the same topics. It only uses public shares. On
kepthive.app's item pages it shows by itself; on a self-hosted instance it's a
button, because asking sends the links you're looking at to the hub (they're
not stored). Anything in the list can be saved into the project in one click.

### Topics belong to the hive

An item's public topics (up to 3, e.g. _AI_ and _Design_ for an AI design tool)
are set by the AI when the hub first sees it, and by the topics people suggest
when they share it. One person's choice never decides alone. In your library
you organise things your own way instead, with projects and tags.

## Instances and the hub

Kepthive is one codebase that runs in two roles.

- **Instance**: any Kepthive install. It has its own database, its own AI
  provider and its own URL. Your library, notes and private saves never leave
  it unless you sync them.
- **Hub**: kepthive.app, the instance that hosts the hive (kepthive.com is the
  project site: what Kepthive is, how to use it, and links to the code).

```
 your instance (your DB, your AI)            kepthive.app (hub)
 ┌──────────────────────────────┐            ┌──────────────────────┐
 │ your library                 │   share    │ the hive             │
 │ save → AI extraction         │ ─────────▶ │ picks · reviews      │
 │ projects · tags · notes      │   sync     │ topics · search      │
 │                              │ ◀───────── │ what others kept     │
 └──────────────────────────────┘            └──────────────────────┘
```

There is one hub, so the community's knowledge adds up in one place instead of
splitting across many. A self-hosted instance is your private library connected
to it. An instance knows it is the hub when its own address
(`BETTER_AUTH_URL`) is the hub's address (`HUB_URL`, `https://kepthive.app` by
default).

## Connecting an instance to the hub

1. Create an account on kepthive.app and create an **API key** in Settings.
2. On your instance, paste it in Settings under **Sync with kepthive.app**.

Without a connection the instance works fully on its own for your library. Its
home page points to the hub, and sharing publicly asks you to connect first.

## What is shared

| Sent to the hub                                                                    | Stays on your instance    |
| ---------------------------------------------------------------------------------- | ------------------------- |
| What you share publicly: picks, reviews, tips and guides, with the item's link     | Your AI keys and database |
| Your projects, saves, notes, private summaries and drafts, only when you send them | What you don't send       |

## Hub API

An API key authenticates as your kepthive.app user, so a share from an
instance is stored exactly like one made on kepthive.app.

| Method   | Path                      | Description                                      |
| -------- | ------------------------- | ------------------------------------------------ |
| `POST`   | `/api/contributions`      | Share a pick, review, tip or guide on a link     |
| `DELETE` | `/api/contributions/{id}` | Delete a share                                   |
| `GET`    | `/api/sync?since=`        | Your projects, saves, notes and drafts           |
| `POST`   | `/api/sync`               | Add or update them, as they are                  |
| `POST`   | `/api/saves/import`       | Add or update saves only                         |
| `GET`    | `/api/saves/import`       | Check a key: who it belongs to                   |
| `GET`    | `/api/items?q=`           | Search public items                              |
| `POST`   | `/api/related`            | What people shared alongside some links (public) |
| `GET`    | `/api/news/{category}`    | Public news for a topic                          |

The instance keeps a copy of each share with its hub id, so you can see and
delete it from your instance. Picks and reviews are one per user per item, so
sharing again updates them.

**The hub describes public items itself.** A share sends only the link, and
the hub ignores any title or summary in synced saves. A link it hasn't seen
becomes a placeholder ("Describing this link…") and the share is answered
straight away. After answering, the hub reads the page and describes it with
its own AI and neutral prompt. Nothing anyone wrote about the link goes in: not
a public share, a private note, or summary instructions. If that fails, it's
tried again (at most once an hour) when someone opens the item, or shares or
syncs another link. A known item is never overwritten, so no instance, and no
one's AI or instructions, decides what everyone sees.

**The same goes for what you save on the hub itself.** When you add a note, tags,
a picture or summary instructions, or import a file, what the AI makes of them
stays on your save: its title, private summary and the links it mentions. The item is described
separately, from its page. You see your own title until the page gives a name,
which some pages, such as social posts behind a login, never do. An assistant
reading your library therefore doesn't get other people's words from a link's
title. What a page says about another link isn't used for that link either, and
nor is where another account says a link leads: only your own saves are looked up by
the link you pasted, everyone else's by the address the page itself is at.

### Limits

Each account has limits on what costs the hub, counted in the `usage` table
(kept two days). Over a limit, the API answers `429` with a message and the
app shows it; an instance syncing shows the hub's message too.

| What                             | Default  | Setting                     |
| -------------------------------- | -------- | --------------------------- |
| Shares (picks, reviews, tips...) | 30/hour  | `LIMIT_SHARES_PER_HOUR`     |
| Links reported                   | 20/day   | `LIMIT_REPORTS_PER_DAY`     |
| New links to read and describe   | 100/day  | `LIMIT_NEW_LINKS_PER_DAY`   |
| Private summaries on request     | 50/day   | `LIMIT_SUMMARIES_PER_DAY`   |
| Notes without a link             | 200/day  | `LIMIT_NOTES_PER_DAY`       |
| Cells suggested                  | 10/day   | `LIMIT_SUGGESTIONS_PER_DAY` |
| Synced saves                     | 1000/day | `LIMIT_SYNCED_PER_DAY`      |

An account's first day gets 20% of each (`LIMIT_NEW_ACCOUNT_PERCENT`), so
throwaway accounts are of little use. Sign-up and "Forgot password?" have a
Cloudflare Turnstile check when `TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY`
are set, on the forms and their APIs alike. Saving a link that's already known
costs nothing. Limits are on by default on the hub and off on a self-hosted
instance; `LIMITS=on` or `off` changes that.

## Paid AI

`src/lib/ai-balance.ts` decides whether the AI runs for an account, and records what
it cost. The settings are in the [README](../README.md#paid-ai), and without them the
AI is for everyone.

- **People use the real cost.** It's the tokens the AI service reports for each
  call, times your prices. An answer nobody could read counts too, as it was paid
  for. A call that got no answer costs nothing.
- **Pollen is only how it's shown.** One is $0.0001. Everything is kept in millionths
  of a dollar and rounded down to show it, so small calls add up exactly. The name is
  `UNIT` in that file.
- **Every call says who pays.** `ask` in `src/lib/ai.ts` is the only way to the AI,
  and it checks what's left first, so a new feature can't forget to.
- **Only the AI stops.** Without pollen, a link is described from its page, as on
  a Kepthive without AI. **Describe with AI** does it properly later.
- **What's left isn't stored.** It's what the paid month in `ai_month` includes, less
  everything charged in `ai_usage` since it started, so it can't disagree with the
  records.
- **Nothing carries over.** Only the latest month that has started counts. The next one
  replaces it, whatever was left.
- **A payment counts once.** Each month has a unique `reference`, such as the invoice's
  id. `giveMonth` with the same one again does nothing, so a payment service can safely
  repeat itself.
- **What a call cost and what it was charged are separate** (`micros` and `charged`).
  They're the same for whoever pays, and nothing is charged to admins.
- **Many calls at once can't go far over.** The cost is only known afterwards, so a
  call under way counts as the most it could cost, and calls start one at a time for
  each account. The last one can go over by a small part of its cost, which nobody
  owes.
- **Descriptions made later count too**, for whoever saved the link first, or shared
  it. A link saved with your own words is read twice, once for you and once for
  everyone. If that person has no pollen, or there's nobody, it's described from its
  page.
- **The record says nothing about what was read**: only the account, task, model,
  tokens and cost.

**Why not Cloudflare AI Gateway's cost?** It's [an estimate from the same tokens and
prices](https://developers.cloudflare.com/ai-gateway/observability/costs/), not the
bill. It doesn't come with the answer: it takes another request, a key that can read
your logs, and may be missing. Ours works with any AI service.

The daily [limits](#limits) still apply on top.

## Dangerous links

`src/lib/sites.ts` asks a DNS service that blocks malware and phishing for a
site's address. An answer of `0.0.0.0` means it's blocked. The answer is kept in
`site_check`, one row per site, and everything on that site follows it.

- **Nothing opens it.** `readPage` checks each address before requesting it,
  redirects included, and throws `DangerousSite`. Every feature that reads a
  page goes through it, so nothing reaches the AI either.
- **A new link waits in nectar** with a warning, to delete or **Turn into honey anyway**.
  Moved anyway, it's saved without being opened or described.
- **It's never public.** Sharing it is refused, on the instance and on the hub,
  and feeds, search, news and "what others kept" leave it out.
- **Imported and synced links** go to the library as they are, with the warning.
- **Sites are checked again** at most once a day, when a page that shows them is
  opened: up to 20 at a time, after the page is sent. If a site is cleared, the
  warnings go and its shares come back.
- **If the service can't be reached**, its last answer counts and a new site is
  let through, so saving still works.

### Sites for adults

The hub is open to people from 16, so links for adults can't be saved or shared
there. `ADULT_FILTER_URL` is a second DNS service, which blocks adult content as
well as dangerous sites. A site only the second one blocks is `adult`. It's on by
default on the hub and off elsewhere, as your own instance is up to you.

- **It can't be saved**, so unlike a dangerous link it doesn't wait in nectar, and
  can't be kept anyway. `addSave` refuses it, whichever way it arrives. Pasted,
  imported and synced lists leave it out and say so.
- **It's never opened**, also when a short link leads there, and never public.
- **What you write is checked too**: a review or tip can't link to one.
- **The hub never trusts another copy.** Anyone can change the code they run, so
  the hub checks every site itself, in each synced, imported or shared link, before
  it keeps anything. If the service doesn't answer for a new site, that link is
  refused for now and stays unsent. Something you save on the hub itself still
  works then, and is checked when you next see it.
- **Before a link goes public** the hub also follows it, if it hasn't read it yet, to
  see where it leads. In a private library that happens later, in the background.
- **A page can say so itself**, with the [RTA label](https://www.rtalabel.org) or a
  `rating` of `adult` or `mature`, in a meta tag or header. `readPage` looks for it
  on every page it reads, and that link is then refused, also when its site isn't on
  the list. A page that can't be read, or has no label, isn't caught.
- **Found out later**: it leaves the public pages and can't be shared. A save made
  before stays in that person's honey, with a notice, as deleting someone's things
  without asking is worse. That includes a synced or imported link whose page turns
  out to have a label, as those pages are read in the background.
- **A moderator can allow a site** that the list, or a label on its pages, is wrong
  about. That never lets a dangerous one through.

### Reports

New bad sites take a while to reach any list, and a list of sites can't tell about one
page, so people can report a link (`src/lib/reports.ts`), as dangerous or as not
suitable for people under 18.

- **A report only changes what its author sees**: a notice, and they can't
  share the link. Otherwise anyone could take down a site they dislike.
- **Moderators review reports of public links** at `/admin/reports`. A link that's
  only in private libraries stays private, reported or not.
- **Blocking covers the whole site**, exactly like one on the list: it's never
  opened, and its shares are hidden. That includes what's under it, such as
  `old.reddit.com` for `reddit.com`, and its other addresses, such as `redd.it`
  (`addressesOf` in `src/lib/urls.ts`). It stays until it's unblocked there,
  whatever the list says and even with checks off.
- **One link can be blocked** when it's not suitable for people under 18 but its site
  is fine otherwise, such as a post on Reddit.
- **A site can be blocked by name**, without a report. It's `banned`: like a site for
  adults, nothing on it can be saved, shared or synced here, but the message says it
  isn't allowed. What people saved before stays theirs, with a notice.
- **Each instance has its own reports.** Public links live on the hub, so that's
  where to report them for everyone.

## Forgotten passwords

Better Auth makes and checks the links, and `src/lib/password-reset.ts` emails
them through `src/lib/email.ts`, the only file that knows the email services.

- **Asking tells nothing.** The answer is the same whether or not the email has an
  account, and the email is sent after answering, so the time it takes is no clue.
- **A link works once, for an hour.** Setting a password cancels the account's
  other links and signs it out everywhere.
- **At most 3 emails an hour** per account, so nobody can fill someone's inbox.
  This applies everywhere, whatever `LIMITS` says.
- **The link's address comes from `BETTER_AUTH_URL`**, never from the request.
- **The email has no name or username in it**, as anyone can sign up with someone
  else's email and choose those.

## Names

Anyone can choose any name, so `src/lib/names.ts` checks each one when an account is
made or changed, whichever page or API it comes from.

- **Some usernames are kept back**, such as `admin` and `support`, so nobody can
  pose as the people who run the site. Admins can use them.
- **Names are at most 80 characters**, and characters that hide or reorder text are
  taken out.
- **Names aren't unique, usernames are**, so what others share shows both.

## Confirming an email

Anyone can type someone else's email at sign-up, so until it's confirmed the account
is private. `src/lib/email-confirmation.ts` makes and checks the links. It applies
once emails are set up, to old accounts too.

- **Nothing that others see**: sharing, voting, following and suggesting a cell are
  refused in `src/lib`, so pages and the API are covered alike. Reports still
  work, as only moderators see those.
- **Nothing that outlives a new password**: API keys, connected assistants and
  two-factor sign-in need a confirmed email. So "Forgot password?" gives the account
  to the email's owner. The exception is one that already had two-factor sign-in
  when this was added: it still asks for a code, and the README says how to turn
  that off.
- **That link confirms the email too**, and removes keys and assistants from before,
  as they may be someone else's.
- **A link only works for whoever is signed in to its account.** Otherwise the owner
  of the email could confirm a stranger's account by opening it. That's why Better
  Auth's own links aren't used.
- **Links work once, for an hour**, at most 3 are sent an hour, and only a hash of
  the token is stored.

## Changing account details

The profile page (`src/lib/profile.ts`) changes a name, username, email or
password. `src/lib/email-change.ts` makes and checks the links for a new email.

- **A new email or password needs the current password**, so an open laptop isn't
  enough. That's why Better Auth's own way to change an email stays off: it only
  asks for a session.
- **A new email counts once its link is used**, so a typo can't lock anyone out.
  The link opens a page with a button, as some email apps open every link.
- **The old address is warned first**, while it can still set a new password. That
  stops the change.
- **A link works once, for an hour**, and only the newest one does. At most 3
  changes can be asked for an hour. Only a hash of the link's token is stored.
- **A taken email gets the same answer** as a free one, so it doesn't tell who has
  an account.
- **A new password signs out other devices**, and cancels links sent before it.
- **A new username moves the public page.** The old address stops working, and
  anyone can take the old name.

## Deleting an account

`src/lib/delete-account.ts` deletes an account and everything only it has.

- **It needs the current password, and a two-factor code** if that's on, from the app or
  a backup code. Better Auth's own way stays off, as it skips the password for whoever
  signed in within a day, and never asks for a code.
- **The database does most of it.** Every table with a `user_id` deletes or empties it
  with the account. So give a new one a foreign key that says which.
- **What the database can't see is deleted by hand:** other people's follows of the
  account, and links that were emailed to change its email or password.
- **Items stay**, as they're shared by everyone who saved the link. So do the
  records of AI use and paid months, with nobody's name on them.
- **It's all or nothing**, in one transaction.
- **On a self-hosted instance** only the account there goes. The one on the hub
  is separate.

## Guessing passwords

`src/lib/guessing.ts` limits wrong passwords, as hooks inside Better Auth.

- **Forms and API count together.** Better Auth's own limit only sees requests to
  its API, and our forms call it directly. It also counts in memory, which
  Workers don't share, so it stays only as a first barrier.
- **Two limits**: 20 in 15 minutes from one network, which stops trying a few
  passwords on many accounts, and 100 an hour for one account, which stops many
  networks. They apply whatever `LIMITS` says.
- **A try counts before the password is checked**, so many at once don't slip
  through, and is taken back unless the password was wrong.
- **The network is only as good as its header.** On Workers it's
  `CF-Connecting-IP`, which Cloudflare sets. Elsewhere it's `X-Forwarded-For`,
  which your proxy should overwrite. The account limit holds either way.
- **Wrong two-factor codes count too** when they're asked for while signed in, as
  Better Auth only limits those while signing in.
- **Creating an API key needs the password too**, as a key outlives the session
  that made it.

## Two-factor sign-in

Better Auth's two-factor plugin makes and checks the codes, and
`src/lib/two-factor.ts` adds what the pages need around it.

- **A password alone gets nothing.** Until the code is right there's no session
  and no token, whether you sign in with an email or a username, on the page or
  through the API.
- **It's on only after a first code**, so a half-finished setup can't lock anyone
  out. The backup codes are shown before that, for the same reason.
- **Turning it on signs out other devices**, as they got in without a code.
- **Guessing is limited**: 5 tries per sign-in, and 10 wrong codes in a row lock
  the account's codes for 15 minutes. Codes asked for while signed in, such as to
  delete the account, count with [wrong passwords](#guessing-passwords). This
  applies whatever `LIMITS` says.
- **A code works once** (`src/lib/used-codes.ts`), so one that was seen or copied
  is of no use after you typed it. The app shows the next within 30 seconds.
- **No "trust this device".** Staying signed in already saves typing codes, and
  it would be one more thing to steal.
- **The QR code is drawn by the server**, so the secret goes to no other site.
- **Turning it off, or getting new backup codes, needs the password and a code**, from
  the app or a backup code. Better Auth's own API for these, and for showing the
  secret again, asks only for the password, so it's closed.

## Connecting assistants

Assistants such as ChatGPT connect to the MCP server by signing in, with OAuth
2.1. Better Auth's OAuth provider does the protocol, `src/lib/oauth.ts` sets it up,
`src/lib/connect.ts` is the page where people approve, and `src/lib/assistants.ts`
is what they approved.

- **The person decides, not the app.** An app can only ask for "the library". What
  it can do is chosen on our page, with notes off, and is never full access.
- **A token only says whose assistant it is.** What it can do is looked up on each
  request, so a change or **Disconnect** works at once. Tokens are stored as
  hashes, last an hour, and work with the MCP server only.
- **It asks every time.** Anything on a computer can claim to be Claude Code, so an
  earlier yes never lets an app in silently.
- **It needs the password**, unless they signed in within 10 minutes, as it
  outlives the session. Two-factor codes apply, as it's the usual sign-in.
- **The page shows where the app is**, not only its name, which it makes up.
- **Codes are hard to steal**: they go only to an address the app registered, work
  once, and need the secret (PKCE) that the app kept. Using a code or an old
  refresh token twice ends what it gave. Apps with a secret of their own keep the
  same refresh token, as Gemini needs: without the secret, it's no use to a thief.
- **Apps introduce themselves**, with a public page
  ([CIMD](https://datatracker.ietf.org/doc/draft-ietf-oauth-client-id-metadata-document/))
  or by registering. Private addresses are refused, registering is limited, and
  apps nobody connected are deleted after a week.
- **What isn't needed is closed.** Better Auth's other OAuth endpoints answer 404.

`src/lib/connect.test.ts` goes through the usual attacks.

## Design rules

- **Library and hive stay separate.** Library code never depends on the
  hive being there, and the hive never reads private data.
- **Same code everywhere.** The hub is not a fork or a separate service.
- **Private by default.** Nothing leaves an instance unless the user shares
  or syncs it.
- **The hub does no AI work for instances.** Each instance extracts details with
  its own provider and sends structured data.
- **Keys are per user and revocable.** Those for AI assistants, and assistants
  connected by signing in, can only save, or save and read, and are refused by
  every route except the MCP server. Abuse is handled per account: rate limits,
  revoking keys, removing reviews.

## Integrations

Integrations change fast, so none of them is part of the core. The core is the
service layer (`src/lib`) and the HTTP API. Each integration is a small,
optional adapter in `src/integrations/<name>/` that only uses `src/lib`, so
adding, replacing or removing one doesn't touch the rest of the app.

The **MCP server** (`src/integrations/mcp`, at `/mcp`) lets AI assistants save
links with what they're about, and notes without a link. Those allowed to
read can also search your library, open a save, load a project, and sort
your drafts and saves into projects. Notes are left out unless you allow them for
that assistant. The assistant does the thinking with its own AI, so this costs the
instance none.

Other planned adapters, roughly in order:

| Adapter         | What it gives you                                                                                              |
| --------------- | -------------------------------------------------------------------------------------------------------------- |
| Markdown export | Your saves as a folder of `.md` files: an LLM-readable knowledge base or agent memory, also usable in Obsidian |
| Feeds           | RSS / JSON feed of a public collection                                                                         |
| Webhooks        | Notify other apps (Zapier, n8n, your scripts) when you save something                                          |

Other agent protocols can be added the same way as they appear.

## Apps

- **Web app (PWA)**: install it from any instance's URL.
- **Mobile app**: asks for a server on first launch, either kepthive.app or
  your own instance URL, then signs in with a token (`Authorization: Bearer`).
