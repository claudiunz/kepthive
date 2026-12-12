# Contributing to Kepthive

Thanks for helping. Bug reports, ideas and pull requests are all welcome.

## Before you start

- **Bugs and ideas**: open an [issue](../../issues/new/choose) first.
- **Larger changes**: describe the idea in an issue before writing code, so we
  can agree on the approach.
- **Questions**: use [Discussions](../../discussions).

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
