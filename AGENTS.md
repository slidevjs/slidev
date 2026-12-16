# Contributing to Slidev

This guide covers work on Slidev itself. For writing presentations, see the [Slidev authoring skill](skills/slidev/SKILL.md).
See [CONTRIBUTING.md](CONTRIBUTING.md) for setup, demos and the contribution workflow.

## Where to work

- `packages/parser/` parses Slidev Markdown. `packages/types/` holds shared types.
- `packages/slidev/` contains the CLI and Vite plugins. `packages/client/` ships the Vue app as source.
- `packages/create-app/` and `packages/create-theme/` scaffold decks and themes.
- `packages/vscode/` contains the VS Code extension.
- `docs/` contains the documentation site. Preview it with `pnpm docs`.
- Vitest tests live in `test/` and individual packages. Playwright specs live in `e2e/`.

## Build and test

Run commands from the repository root. Build before testing and rebuild after changing
workspace dependencies because tests load packages from their built `dist/` directories.

```sh
pnpm install --frozen-lockfile --ignore-scripts
pnpm build
pnpm exec vitest run test/side-editor.test.ts
```

[API snapshot tests](test/api-snapshots.test.ts) check for stale builds of the parser and shared types.
Review [snapshot changes](test/__snapshots__/tsnapi/) when changing their public APIs.

Before opening a PR, run [`pnpm verify`](CONTRIBUTING.md#before-you-open-a-pr).
It runs `pnpm build`, `pnpm typecheck` (vue-tsc), `pnpm lint` (ESLint) and `pnpm test` (Vitest) in order.

Playwright runs separately. After building, run `pnpm test:e2e` with Chromium installed.
The [CI workflow](.github/workflows/test.yml) shows how to install Chromium and its system dependencies.

## Repository conventions

- Use [pnpm catalogs](pnpm-workspace.yaml) for dependency versions (e.g. `catalog:prod`). Check [taze settings](taze.config.ts) for upgrades.
- Submit [documentation changes](CONTRIBUTING.md#documentation) here. Merged changes mirror to `slidevjs/docs`.
  Update `docs/` first, then [sync the authoring skill](skills/GENERATION.md) from the docs diff.
  The [publish script](scripts/publish.mjs) copies `skills/` into `packages/slidev/skills/` for `@slidev/cli`.
- Leave generated declarations such as `docs/components.d.ts` to their generators.
- Follow Conventional Commits for commits and PR titles. The [pre-commit hook](package.json) runs ESLint via lint-staged on staged JS, TS, Vue and JSON files when hooks are installed.
- Leave version bumps, tags and `pnpm release` to maintainers. [Release CI](.github/workflows/release.yml) publishes on version tags.
