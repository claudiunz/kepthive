# Contributing to Kepthive

Thanks for helping. Bug reports, ideas and pull requests are all welcome.
Everyone taking part follows the [code of conduct](CODE_OF_CONDUCT.md).

## Before you start

- **Bugs**: open an [issue](../../issues/new/choose).
- **Ideas**: post them in [Discussions → Ideas](../../discussions/categories/ideas).
- **Questions**: ask in [Discussions → Q&A](../../discussions/categories/q-a).
- **Security problems**: report them privately, see [SECURITY.md](SECURITY.md).
- **Larger changes**: agree on the approach in an issue or discussion before
  writing code.

## How features get picked

1. Anyone posts an idea in **Discussions → Ideas**.
2. People **upvote** the ideas they want. Sort by _Top_ to see the most wanted.
3. Each month, the most wanted ideas that fit Kepthive move to the public
   **[Roadmap](../../projects)** board as issues: _Next_, _In progress_, _Done_.
4. Issues labelled `good first issue` or `help wanted` are open for
   contributors to pick up. Comment on one before starting, so two people
   don't build the same thing.

## How a change gets in

Every change, the maintainer's included, goes through a pull request:

1. **Branch** from `main`. Contributors work in a fork; maintainers can branch
   in this repository.
2. **Open a pull request** early. A draft is fine while you work.
3. **CI** runs the `check` job: lint, types, tests, migrations and build. It must
   pass before merging.
4. **Review**: a maintainer reviews within a week. Resolve every conversation
   before merging.
5. **Squash merge**: the pull request becomes one commit on `main`, and its
   branch is deleted.
6. **Deploy**: every commit on `main` goes live on kepthive.app within a few
   minutes, so `main` must always work.

### Branch names

Short, with a prefix for the kind of change:

| Prefix     | For                              | Example                   |
| ---------- | -------------------------------- | ------------------------- |
| `feature/` | Something new for users          | `feature/bookmarklet`     |
| `fix/`     | A bug                            | `fix/duplicate-youtube`   |
| `design/`  | Look and feel                    | `design/archive-identity` |
| `docs/`    | Documentation only               | `docs/self-hosting`       |
| `chore/`   | Tooling, dependencies, clean-ups | `chore/biome-2-5`         |

### Pull request titles

The title becomes the commit message on `main`, so write it for someone
reading the history a year from now: one sentence on what changes and, if it
isn't obvious, why. No prefix like `feat:`.

- Good: _Import bookmarks and Pocket, Raindrop and Karakeep exports_
- Good: _Keep products from the same shop as separate items_
- Not: _fix bug_, _updates_, _feat: overhaul styles_

### Keep pull requests small

One change per pull request. A redesign and a new feature are two pull
requests. Small ones get reviewed faster and are easier to undo.

## Setup

See [Getting started](README.md#getting-started). You need Node 24+, pnpm and
Docker. Before pushing, run what CI runs:

```bash
pnpm lint && pnpm typecheck && pnpm test && pnpm build
```

`pnpm format` fixes most lint problems.

## Guidelines

Kepthive aims to stay small and easy to maintain. It's open source, so code
should be an example for other contributors: clear, safe and tested.

- **Keep it simple.** Prefer less code and fewer dependencies. Don't add a
  library for something a few lines can do.
- **Business logic lives in `src/lib`**, shared by pages, server actions and
  the API. Keep routes and components thin.
- **Validate input at the edges** with Zod, and check the user in every server
  action and API route.
- **Fix the cause of security and quality warnings.** Don't dismiss or hide
  them.
- **Test what must not break**, first of all who can see private things. Tests sit
  next to the code as `*.test.ts` and get an empty in-memory database, so they
  need no setup and never touch your library.
- **Settings over hard-coded values.** Limits, keys and addresses come from
  the environment, documented in `.env.example`.
- **Comments explain why**, not what.
- **Docs move with the code.** If you change how something works, update
  `docs/` or the README in the same pull request.

## Database changes

Edit `src/db/schema.ts`, run `pnpm db:generate` and commit the new files in
`drizzle/`. CI fails if the schema and migrations don't match.

Migrations run just **before** the new code deploys, so for a moment the old
code runs on the new schema. Every migration must work with the code that's
already live:

- **Adding** a table, a nullable column or a column with a default is safe.
- **Renaming or removing** takes two pull requests: first stop using it, then
  remove it once that's live.
- **Never edit a migration** that's already on `main`. Add a new one.

## Using AI tools

You can use AI assistants. You're still the author, so:

- Read, understand and test every line before you open the pull request.
- Say in the pull request which tools you used and for what. The template
  has a section for it.
- Don't add AI co-author lines to commits.

Pull requests that look generated and unchecked will be closed.

## License

By contributing, you agree that your contributions are licensed under the
[AGPL-3.0](LICENSE).
