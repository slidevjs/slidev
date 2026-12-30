# Slidev CLI

`@slidev/cli` exposes a binary called `slidev` that you can use to develop, build, and export your slides.

## Prerequisites

To use the CLI, you can either install `@slidev/cli` globally or install it locally in your Node.js project. If you created your project with `npm init slidev`, the CLI is already installed locally.

::: warning
Usually `npx slidev` is not supported because the package name is actually `@slidev/cli`.
:::

The CLI options of the commands obey the following conventions:

- the value of the option can be passed after a space or a `=` character:

  Example: `slidev --port 8080` is equivalent to `slidev --port=8080`

- `true` can be omitted for boolean options:

  Example: `slidev --open` is equivalent to `slidev --open true`

::: info

If you use npm, please don't forget to add `--` before the options to pass them to Slidev:

```bash
npm run slidev -- --remote --port 8080 --open
```

:::

## `slidev [entry]` {#dev}

Start a local server for Slidev.

- `[entry]` (`string`, default: `slides.md`): path to the markdown file containing your slides.

Options:

- `--port`, `-p` (`number`, default: `3030`): port number.
- `--base` (`string`, default: `/`): base URL (see https://vitejs.dev/config/shared-options.html#base).
- `--open`, `-o` (`boolean`, default: `false`): open in the browser.
- `--remote [password]` (`string`): listen to the public host and enable remote control, if a value is passed then the presenter mode, clicker mode, and overview are private and only accessible by passing the given password in the URL query `password` parameter.
- `--tunnel` (`boolean`, default: `false`): open a Cloudflare Quick Tunnel to expose the server publicly (requires `--remote`).
- `--bind` (`string`, default: `0.0.0.0`): specify which IP addresses the server should listen on in the remote mode.
- `--log` (`'error', 'warn', 'info', 'silent'`, default: `'warn'`): Log level.
- `--force`, `-f` (`boolean`, default: `false`): force the optimizer to ignore the cache and re-bundle.
- `--theme`, `-t` (`string`): override theme.

## `slidev build [entry]` {#build}

Build a hostable SPA. See <LinkInline link="guide/hosting" /> for more details.

- `[entry]` (`string`, default: `slides.md`): path to the slides markdown file.

Options:

- `--out`, `-o` (`string`, default: `dist`): output directory
- `--base` (`string`, default: `/`): base URL (see https://vitejs.dev/config/shared-options.html#base)
- `--download` (`boolean`, default: `false`): allow the download of the slides as a PDF inside the SPA
- `--theme`, `-t` (`string`): override theme
- `--without-notes` (`boolean`, default: `false`): exclude speaker notes from the SPA
- `--router-mode` (`'hash' | 'history' | 'memory'`): override `routerMode` in the built output
- `--index` / `--no-index` (`boolean`, default: `true`): generate a root `index.html` listing all decks when building multiple entries (existing `index.html` files are never overwritten; see <LinkInline link="features/multi-entry-build" />)
- `--serve` (`boolean`, default: `false`): preview the built output after building (single-entry builds only)

## `slidev preview [entry]` {#preview}

Preview the built SPA locally.

- `[entry]` (`string`, default: `slides.md`): path to the slides markdown file.

Options:

- `--out` (`string`, default: `dist`): output directory.
- `--base` (`string`): base URL (inferred from built `index.html` if omitted, defaulting to `/`).
- `--port`, `-p` (`number`, default: `3030`): port number.
- `--open`, `-o` (`boolean`, default: `false`): open in the browser.
- `--remote` (`boolean`, default: `false`): listen on public host (`0.0.0.0`) and print network URLs.

## `slidev export [...entry]` {#export}

Export slides to PDF (or other format). See <LinkInline link="guide/exporting" /> for more details.

- `[entry]` (`string`, default: `slides.md`): path to the slides markdown entry.

Options:

- `--output` (`string`, default: use `exportFilename` (see https://sli.dev/custom/#headmatter) or use `[entry]-export`): path to the output.
- `--format` (`'pdf', 'png', 'pptx', 'pptx-editable', 'md', 'html'`, default: `'pdf'`): output format. `pptx` exports each slide as an image; `pptx-editable` rebuilds them as native PowerPoint shapes with selectable text; `html` builds a single self-contained interactive HTML file without Playwright.
- `--timeout` (`number`, default: `30000`): timeout for rendering the print page (see https://playwright.dev/docs/api/class-page#page-goto).
- `--wait` (`number`, default: `0`): extra delay in milliseconds before exporting.
- `--wait-until` (`'networkidle', 'load', 'domcontentloaded', 'none'`, default: `'networkidle'`): wait until the specified event before exporting each slide.
- `--range` (`string`): page ranges to export (example: `'1,4-5,6'`).
- `--dark` (`boolean`, default: `false`): export as dark theme.
- `--with-clicks`, `-c` (`boolean`, default: `true` for PPTX formats, `false` otherwise): export pages for every click animation (see https://sli.dev/guide/animations.html#click-animation). Can be overridden per slide (see https://sli.dev/features/slide-export).
- `--theme`, `-t` (`string`): override theme.
- `--executable-path` (`string`): browser executable to use instead of the one bundled with Playwright.
- `--with-toc` (`boolean`, default: `false`): export pages with an outline (table of contents).
- `--per-slide` (`boolean`, default: `false`): render slides one by one. Works better with global components, but PDF exports lose cross-slide links and accessibility tags.
- `--scale` (`number`, default: `2`): scale factor for image export.
- `--omit-background` (`boolean`, default: `false`): remove the default browser background
- `--tagged` / `--no-tagged` (`boolean`, default: `true`): generate a tagged (accessible) PDF (not preserved when merging pages with `--per-slide`).

## `slidev export-notes [...entry]` {#export-notes}

Export presenter notes to PDF. Only slides with notes are included, with their titles and slide numbers, but without slide previews. See [Exporting Presenter Notes](../guide/exporting#presenter-notes) for examples and prerequisites.

- `[entry]` (`string`, default: `slides.md`): path to the slides markdown entry.

Options:

- `--output` (`string`, default: `[exportFilename]-notes.pdf` if `exportFilename` is configured, otherwise `[entry]-export-notes.pdf`): path to the output. The `.pdf` extension is added if omitted.
- `--timeout` (`number`, default: `30000`): timeout in milliseconds for rendering the print page.
- `--wait` (`number`, default: `0`): extra delay in milliseconds before exporting.
- `--tagged` / `--no-tagged` (`boolean`, default: `true`): generate a tagged (accessible) PDF.
- `--click-markers` / `--no-click-markers` (`boolean`, default: `true`): show the numbered badges of [click markers](../features/click-marker).
- `--theme`, `-t` (`string`): override theme.

## `slidev format [entry]` {#format}

Format the markdown file. Note that this won't format the content of the slides, only the organization of the markdown file.

- `[entry]` (`string`, default: `slides.md`): path to the slides markdown entry.

## `slidev mcp [entry]` {#mcp}

Start an MCP (Model Context Protocol) server over stdio for AI agents to inspect and edit the slides. See <LinkInline link="features/mcp" />.

- `[entry]` (`string`, default: `slides.md`): path to the slides markdown entry.

## `slidev migrate [entry..]` {#migrate}

Scan slide decks, `package.json` scripts, and local components/layouts to detect and install optional v54 packages (`@slidev/addon-*`, `@slidev/export`, `@slidev/mcp`, `pptxgenjs`, `@iconify-json/ph`). See <LinkInline link="guide/migration-v54" />.

- `[entry..]` (`string`, default: `slides.md`): one or more markdown entry files to scan.

Options:

- `--dry-run` (`boolean`, default: `false`): report missing optional packages and the install command without installing.
- `--yes`, `-y` (`boolean`, default: `false`): install missing packages without interactive confirmation.
- `--dev` / `--no-dev` (`boolean`, default: `true`): install missing packages as `devDependencies` (pass `--no-dev` for `dependencies`).

## `slidev theme [subcommand]` {#theme}

Theme-related operations.

Subcommands:

- `eject [entry]`: Eject the current theme into the local file system. See <LinkInline link="features/eject-theme" />.
  - `[entry]` (`string`, default: `slides.md`): path to the slides markdown entry.
  - Options:
    - `--dir` (`string`, default: `theme`): the output dir.
    - `--theme`, `-t` (`string`): override theme.
