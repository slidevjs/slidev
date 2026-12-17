# Contributing

Excited to hear that you are interested in contributing to this project! Thanks!

## Documentation

Documentation is now being synced from the [`/docs`](https://github.com/slidevjs/slidev/tree/main/docs) folder to the [`slidevjs/docs`](https://github.com/slidevjs/docs) repo.

All Pull Requests for documentation changes should still be made to this repository. Any merged changes will be automatically mirrored to the new documentation repo.

The easiest way to contribute documentation to this project is to follow these steps:

1. [Fork the repository](https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/working-with-forks/fork-a-repo), for example to `https://github.com/octocat/slidev`, where `octocat` is your GitHub username.
2. Clone the newly forked repo from your GitHub account
3. Create a new branch to add your work to, i.e. `git checkout -b docs/update-contributing-guidelines`
4. Make your changes and commit them
5. Push the branch to your fork
6. Go to [https://github.com/slidevjs/slidev/pulls](https://github.com/slidevjs/slidev/pulls), there should be a "Compare & Pull Request" button, where you can create a PR.

## Setup (in your browser)

You can contribute through a development environment in your browser by clicking the following button:

[![Open in Gitpod](https://gitpod.io/button/open-in-gitpod.svg)](https://gitpod.io/#https://github.com/slidevjs/slidev)

## Setup (locally)

This project uses [`pnpm`](https://pnpm.io/) to manage the dependencies, install it if you haven't via

```bash
npm i -g pnpm
```

Clone this repo to your local machine and install the dependencies.

```bash
pnpm install
```

## Development

To build all the packages at once, run the following command on the project root

```bash
pnpm build
```

Build with watch mode

```bash
pnpm dev
```

### Run Demo

To run Slidev locally, you can run

```bash
pnpm demo:dev
```

Or with the real-world example `Composable Vue`:

```bash
pnpm demo:composable-vue
```

The server will restart automatically every time the builds get updated.

### Testing

Tests resolve workspace packages to their built `dist/`, so run `pnpm build` before testing and rebuild after editing workspace packages.

Run a single Vitest file:

```bash
pnpm exec vitest run test/side-editor.test.ts
```

- When changing public APIs in `@slidev/parser` or `@slidev/types`, review the [`tsnapi` snapshot changes](test/__snapshots__/tsnapi/). [`test/api-snapshots.test.ts`](test/api-snapshots.test.ts) also checks for stale builds.
- Playwright E2E tests (`e2e/*.spec.ts`) run separately from `pnpm verify`. Install Chromium as shown in [CI](.github/workflows/test.yml), then run `pnpm test:e2e`.

### Before you open a PR

Run the full local gate:

```bash
pnpm verify   # build → typecheck → lint → test
```

Use Conventional Commits for commit messages and PR titles (for example, `fix(parser): ignore empty font entries`). Leave version bumps, tags, and `pnpm release` to maintainers.

## Project Structure

### Monorepo

We use a monorepo to manage multiple packages:

```
packages
  slidev/          - main package entry, holds the code on Node.js side
  client/          - main frontend app (shipped as source)
  parser/          - parser for Slidev's extended Markdown format
  types/           - shared TypeScript types
  export/          - PDF, PNG, PPTX, and notes export pipeline
  addon-*/         - built-in addons (drawing, mermaid, monaco, katex, etc.)
  create-app/      - scripts and template for `npm init slidev`
  create-theme/    - scripts and template for `npm init slidev-theme`
  vscode/          - the VSCode extension
```

The documentation site lives in `docs/` (preview locally with `pnpm docs`).

## Code Style and Conventions

Don't worry about the code style as long as you install the dev dependencies. Git hooks will format and fix them for you on committing.

- **Dependencies**: Manage versions through [pnpm catalogs](pnpm-workspace.yaml) (for example, `catalog:prod`) rather than hardcoding versions. Check [`taze.config.ts`](taze.config.ts) before upgrading.
- **Generated files**: Avoid hand-editing generated files such as `docs/components.d.ts`. For new features or API changes, update the [Slidev authoring skill](skills/slidev/SKILL.md) following [`skills/GENERATION.md`](skills/GENERATION.md); [`scripts/publish.mjs`](scripts/publish.mjs) copies `skills/` into `packages/slidev/skills/` on publish.

## Thanks

Thank you again for being interested in this project! You are awesome!
