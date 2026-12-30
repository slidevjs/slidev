---
outline: deep
---

# Migrating to v54

Slidev v54 makes heavyweight integrations **opt-in** so new and existing decks only install the packages they actually use. A minimal `@slidev/cli` install drops from **544 MiB (679 packages)** to **138 MiB (397 packages)** — a **75% reduction** in disk footprint.

## Quick Migration (`slidev migrate`) {#quick-migration}

After upgrading `@slidev/cli` to v54, run the built-in migration command in your project:

```bash
pnpm slidev migrate
```

Or preview what your project needs without installing anything:

```bash
# Preview missing optional packages and the install command
pnpm slidev migrate --dry-run

# Install all missing optional packages without confirmation
pnpm slidev migrate --yes

# Scan multiple entry decks at once
pnpm slidev migrate deck1.md deck2.md
```

`slidev migrate` parses your slide decks (including imported `src:` files), inspects `package.json` scripts, and scans `components/`, `layouts/`, and `setup/` for JSX/TSX files and Phosphor icons. Global layers such as `global-bottom.vue` are checked for Phosphor icons too. It filters out packages that are already installed, prints a reason for each missing package, and installs them in a single command (pass `--no-dev` to install into `dependencies` instead of `devDependencies`).

## Optional Official Addons {#optional-addons}

Heavy official addons are now **optional peer dependencies** of `@slidev/cli`. Slidev still auto-detects them whenever your slides use their syntax, headmatter, or `setup/*` files:

- **In development (`slidev`)**: Slidev keeps the dev server running and displays an in-app install dialog in the browser to install the missing package and restart automatically.
- **In build or export (`slidev build` / `slidev export`)**: Slidev prompts interactively in the terminal, or prints the exact install command in non-interactive CI environments.

| Feature               | Package                       | Auto-activation triggers                                                                                                      | Opt-out headmatter             |
| --------------------- | ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | ------------------------------ |
| Monaco Editor         | `@slidev/addon-monaco`        | `{monaco}`, `{monaco-diff}`, `{monaco-run}`, `{monaco-write}`, `monaco` headmatter, `setup/monaco.*` / `setup/code-runners.*` | `monaco: false`                |
| Mermaid Diagrams      | `@slidev/addon-mermaid`       | `mermaid` fences, `<Mermaid>`, `setup/mermaid.*` / `setup/mermaid-renderer.*`                                                 | —                              |
| LaTeX Math (KaTeX)    | `@slidev/addon-katex`         | `$...$`, `$$...$$`, `katex` fences, `<KaTexBlockWrapper>`, `katex` headmatter, `setup/katex.*`                                | `katex: false` / `math: false` |
| Typst Math & Diagrams | `@slidev/addon-typst`         | `math: typst`, `typst` fences, `<TypstBlockWrapper>`, `typst` headmatter, `setup/typst.*`                                     | `typst: false` / `math: katex` |
| Shiki TwoSlash        | `@slidev/addon-twoslash`      | `twoslash` code/snippet blocks, `twoslash` headmatter                                                                         | `twoslash: false`              |
| Comark / MDC Syntax   | `@slidev/addon-comark`        | `comark: true` or `mdc: true` in headmatter                                                                                   | `comark: false` (default)      |
| Anime.js Animations   | `@slidev/addon-anime`         | `v-anime` directive or `@slidev/addon-anime` imports _(recommended)_                                                          | —                              |
| Legacy VueUse Motion  | `@slidev/addon-vueuse-motion` | `v-motion` directive _(soft-deprecated compatibility addon)_                                                                  | —                              |
| Vue JSX / TSX         | `@slidev/addon-vue-jsx`       | `<script lang="jsx">` / `<script lang="tsx">`, or `.jsx`/`.tsx` files in `components/`, `layouts/`, or `setup/`               | —                              |

Install only the addons your deck uses, for example:

```bash
pnpm add -D @slidev/addon-katex @slidev/addon-mermaid @slidev/addon-monaco
```

::: tip Bundled Addons
Lightweight official addons — `@slidev/addon-drawing`, `@slidev/addon-plantuml`, `@slidev/addon-pwa` (requires optional `vite-plugin-pwa`), and `@slidev/addon-recording` — remain bundled with `@slidev/cli` and require no changes.
:::

::: info `comark: true` in Older Starters
Older Slidev starter templates included `comark: true` in headmatter by default. If your deck does not use Comark/MDC syntax (such as `::code-group` or inline `{style="..."}`), simply delete `comark: true` from headmatter instead of installing `@slidev/addon-comark`.
:::

## Exporting (`@slidev/export` & `pptxgenjs`) {#exporting}

- **CLI Export (`slidev export`, `slidev export-notes`, `download: true`, `seoMeta.ogImage: auto`)**: PDF, PPTX, PNG, and Markdown export now require `@slidev/export` alongside `playwright-chromium`:

  ```bash
  pnpm add -D @slidev/export playwright-chromium
  ```

- **Standalone HTML Export (`slidev export --format html`)**: Builds a single self-contained HTML file using Vite directly — **no `@slidev/export` or Playwright required**.
- **Browser Exporter PPTX (`/export`)**: Browser-side PPTX export now requires `pptxgenjs` as an optional peer dependency (`pnpm add -D pptxgenjs`). PDF and `PNGs.gz` exports in `/export` work without it.

See <LinkInline link="guide/exporting" /> for details.

## MCP Server (`@slidev/mcp`) {#cli-vite-plugins}

The Slidev MCP server (`/__mcp` dev server endpoint and `slidev mcp` stdio CLI) is now an optional peer dependency loaded lazily on demand:

```bash
pnpm add -D @slidev/mcp
```

See <LinkInline link="features/mcp" /> for details.

## Removed: `--inspect` / `vite-plugin-inspect` {#inspect}

The built-in `--inspect` CLI flag (`vite-plugin-inspect` and `slidev.inspect` plugin options) has been **removed** in v54. Because Slidev merges your project's `vite.config.ts`, you can enable [Vite DevTools](https://devtools.vite.dev/) (`@vitejs/devtools`) — or `vite-plugin-inspect` — directly in `vite.config.ts` whenever you need module or plugin inspection:

```bash
pnpm add -D @vitejs/devtools
```

```ts [vite.config.ts]
import { DevTools } from '@vitejs/devtools'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [DevTools()],
})
```

See [Configure Vite and Plugins](/custom/config-vite) for more details.

## Phosphor Icons (`@iconify-json/ph`) {#phosphor-icons}

Slidev's internal UI switched to Carbon icons and no longer bundles `@iconify-json/ph` (4.4 MiB). If your slides or custom components use `i-ph:*` classes or `<ph-* />` icon components, install it directly:

```bash
pnpm add -D @iconify-json/ph
```

`@iconify-json/carbon` and `@iconify-json/svg-spinners` remain bundled.

## Animations: Migrating `v-motion` to `v-anime` {#animations}

`@slidev/addon-vueuse-motion` (`v-motion`) is now an **optional, soft-deprecated compatibility addon** because `@vueuse/motion` is no longer actively maintained.

- **Keep existing slides working immediately**: `pnpm add -D @slidev/addon-vueuse-motion`
- **Recommended for new or updated slides**: migrate to `@slidev/addon-anime` (`v-anime`, powered by Anime.js v4):

```bash
pnpm add -D @slidev/addon-anime
```

```html
<!-- Before (v-motion) -->
<div
  v-motion
  :initial="{ x: -80, opacity: 0 }"
  :enter="{ x: 0, opacity: 1, transition: { duration: 600 } }"
  :click-1="{ x: 80 }"
>
  Slidev
</div>

<!-- After (v-anime — recommended) -->
<div
  v-anime
  :initial="{ x: -80, opacity: 0 }"
  :enter="{ x: 0, opacity: 1, duration: 600, ease: 'outBack' }"
  :click-1="{ x: 80 }"
>
  Slidev
</div>
```

See <LinkInline link="features/anime" /> and <LinkInline link="guide/animations" /> for composables (`useAnime`, `useAnimeTimeline`) and click choreography.

## Templates & CI {#templates-ci}

- **Project Scaffolding (`create-slidev`)**:
  - `starter` (default) pre-installs only `@slidev/addon-anime` and `@slidev/addon-mermaid` for fast installs (~346 MiB vs 545 MiB).
  - `full-demo` (`pnpm create slidev --template full-demo`) pre-installs all optional official addons (`anime`, `mermaid`, `katex`, `typst`, `monaco`, `twoslash`, `vueuse-motion`) to showcase every feature together.
- **CI / Non-Interactive Builds**: Because CI environments cannot respond to interactive install prompts, run `pnpm slidev migrate` locally and commit the added `devDependencies` in `package.json` and your lockfile.
