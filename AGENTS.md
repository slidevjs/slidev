# Repository Guidelines

For Slidev development setup and demos, see [CONTRIBUTING.md](CONTRIBUTING.md).
If you're writing a presentation, use the [Slidev authoring skill](skills/slidev/SKILL.md).

## Project layout

- `packages/parser/` parses Slidev Markdown. `packages/types/` holds shared types.
- `packages/slidev/` contains the CLI and Vite plugins.
- `packages/client/` ships the Vue app as source. Its logos and favicon live in `packages/client/assets/`.
- `packages/create-app/` and `packages/create-theme/` scaffold decks and themes.
- `packages/vscode/` contains the VS Code extension.
- `docs/` contains the documentation site. Preview it with `pnpm docs`.

## Build and run locally

Run commands from the repository root. Tests load workspace packages from `dist/`,
so build before testing and rebuild after editing those packages.

```sh
pnpm install --frozen-lockfile --ignore-scripts
pnpm build
pnpm exec vitest run test/side-editor.test.ts
```

After building, run `pnpm demo:dev` to serve the starter deck locally.

## Tests

- Put Vitest tests in `test/` or the relevant package. Replace the path in the example with any `*.test.ts` file.
- When changing public APIs in the parser or shared types, review the [snapshot changes](test/__snapshots__/tsnapi/). The [API snapshot tests](test/api-snapshots.test.ts) also check for stale builds.
- Playwright runs separately from `pnpm verify`. Install Chromium as shown in [CI](.github/workflows/test.yml), then use `pnpm test:e2e` to run the `*.spec.ts` files in `e2e/`.

## Code style and dependencies

Indent TypeScript with two spaces, use single quotes and omit trailing semicolons. When installed, the [pre-commit hook](package.json) runs ESLint via lint-staged on staged JS, TS, Vue and JSON files.

Use [pnpm catalogs](pnpm-workspace.yaml) for dependency versions (e.g. `catalog:prod`). Check [taze settings](taze.config.ts) before upgrading.

## Documentation and the authoring skill

Submit [documentation changes](CONTRIBUTING.md#documentation) here. Changes to `docs/` sync to `slidevjs/docs` after merge.
For new features or API changes, [update the authoring skill](skills/GENERATION.md) from the docs diff.
The [publish script](scripts/publish.mjs) copies `skills/` into `packages/slidev/skills/` for `@slidev/cli`.
Avoid editing generated files such as `docs/components.d.ts` by hand.

## Commits and pull requests

Use Conventional Commits for commit messages and PR titles, e.g. `fix(parser): ignore empty font entries`.
Before opening a PR, run [`pnpm verify`](CONTRIBUTING.md#before-you-open-a-pr).
It runs `pnpm build`, `pnpm typecheck` (vue-tsc), `pnpm lint` (ESLint) and `pnpm test` (Vitest) in order.

Leave version bumps, tags and `pnpm release` to maintainers. [Release CI](.github/workflows/release.yml) publishes on version tags.
