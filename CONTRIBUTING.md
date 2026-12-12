# Contributing to Kepthive

Thanks for helping. Bug reports, ideas and pull requests are all welcome.

## Before you start

- **Bugs**: open an [issue](../../issues/new/choose).
- **Ideas**: post them in [Discussions → Ideas](../../discussions/categories/ideas).
- **Questions**: ask in [Discussions → Q&A](../../discussions/categories/q-a).
- **Security problems**: report them privately, see [SECURITY.md](SECURITY.md).
- **Larger changes**: agree on the approach in an issue or discussion before
  writing code.

## How features get picked

1. Anyone posts an idea in **Discussions → Ideas**.
2. People **upvote** the ideas they want. Sort by *Top* to see the most wanted.
3. Each month, the most wanted ideas that fit Kepthive move to the public
   **[Roadmap](../../projects)** board as issues: *Next*, *In progress*, *Done*.
4. Issues labelled `good first issue` or `help wanted` are open for
   contributors to pick up. Comment on one before starting, so two people
   don't build the same thing.

## Setup

See [Getting started](README.md#getting-started). You need Node 24+, pnpm and
Docker.

## Guidelines

Kepthive aims to stay small and easy to maintain.

- **Keep it simple.** Prefer less code and fewer dependencies. Don't add a
  library for something a few lines can do.
- **Business logic lives in `src/lib`**, shared by pages, server actions and
  the API. Keep routes and components thin.
- **Validate input at the edges** with Zod, and check the user in every server
  action and API route.
- **Schema changes**: edit `src/db/schema.ts`, then run `pnpm db:generate` and
  commit the migration.
- **Comments explain why**, not what.

## Pull requests

1. Fork the repo and create a branch from `main`.
2. Make your change, keeping it focused on one thing.
3. Run `pnpm lint`, `pnpm typecheck` and `pnpm build`.
4. Open a pull request that explains what changed and why.

By contributing, you agree that your contributions are licensed under the
[AGPL-3.0](LICENSE).
