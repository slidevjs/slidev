---
depends:
  - guide/theme-addon#use-addon
relates:
  - guide/write-addon
  - guide/animations
  - features/anime
  - features/monaco-editor
  - features/mermaid
  - features/plantuml
  - features/latex
  - features/typst
  - features/twoslash
  - features/pwa
  - features/drawing
  - features/recording
  - features/comark
tags: [addon, build]
description: |
  Auto-detected official addons and interactive installation for optional peer dependencies.
---

# Built-in Addons

Slidev organizes its core integrations as official built-in addons. Each addon activates automatically only when your deck uses it, keeping startup time and production bundles lean when features are unused.

To keep `@slidev/cli` fast and lightweight to install, heavyweight and optional official addons (`monaco`, `mermaid`, `katex`, `typst`, `twoslash`, `vueuse-motion`, `anime`, `comark`, `vue-jsx`) are **optional peer dependencies** rather than bundled by default. When your deck uses one that isn't installed yet, Slidev prompts you to install it automatically. Upgrading from v53? See <LinkInline link="guide/migration-v54" /> or run `slidev migrate`.

## Auto-Detected Addons {#auto-detected}

### Bundled Official Addons

These lightweight addons are bundled directly with `@slidev/cli`:

| Addon                     | Short ID    | Auto-activation triggers                                                                           | Opt-out                   |
| ------------------------- | ----------- | -------------------------------------------------------------------------------------------------- | ------------------------- |
| `@slidev/addon-drawing`   | `drawing`   | Enabled by default (`drawings.enabled: true` / `'dev'` / `'build'`, or `drawings.persist` set)     | `drawings.enabled: false` |
| `@slidev/addon-plantuml`  | `plantuml`  | `plantuml` code blocks or `<PlantUml>`                                                             | —                         |
| `@slidev/addon-pwa`       | `pwa`       | `pwa: true`, `pwa: 'dev'`, or `pwa: 'build'` in headmatter _(requires optional `vite-plugin-pwa`)_ | `pwa: false` (default)    |
| `@slidev/addon-recording` | `recording` | Enabled in dev by default (`record: 'dev'` / `true` / `'build'`)                                   | `record: false`           |

### Optional (Opt-in) Official Addons

These addons are optional peer dependencies of `@slidev/cli`. Slidev detects them automatically and prompts to install them on first use:

| Addon                         | Short ID        | Pre-installed in       | Auto-activation triggers                                                                                                                | Opt-out                        |
| ----------------------------- | --------------- | ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------ |
| `@slidev/addon-anime`         | `anime`         | `starter`, `full-demo` | `v-anime` directive or `@slidev/addon-anime` imports in slides _(recommended for animations)_                                           | —                              |
| `@slidev/addon-mermaid`       | `mermaid`       | `starter`, `full-demo` | `mermaid` code blocks, `<Mermaid>`, or `setup/mermaid.*` / `setup/mermaid-renderer.*`                                                   | —                              |
| `@slidev/addon-katex`         | `katex`         | `full-demo`            | Inline/block LaTeX (`$...$`, `$$...$$`), `katex` code blocks, `<KaTexBlockWrapper>`, `katex` headmatter, or `setup/katex.*`             | `katex: false` / `math: false` |
| `@slidev/addon-typst`         | `typst`         | `full-demo`            | `math: typst`, ` ```typst ` code blocks, `<TypstBlockWrapper>`, `typst` headmatter, or `setup/typst.*`                                  | `typst: false` / `math: katex` |
| `@slidev/addon-monaco`        | `monaco`        | `full-demo`            | `{monaco}`, `{monaco-diff}`, `{monaco-run}`, `{monaco-write}` blocks, `monaco` headmatter, or `setup/monaco.*` / `setup/code-runners.*` | `monaco: false`                |
| `@slidev/addon-twoslash`      | `twoslash`      | `full-demo`            | `twoslash` code/snippet blocks or `twoslash` headmatter                                                                                 | `twoslash: false`              |
| `@slidev/addon-vueuse-motion` | `vueuse-motion` | `full-demo`            | `v-motion` directive in slides _(soft-deprecated; use `@slidev/addon-anime` for new decks)_                                             | —                              |
| `@slidev/addon-comark`        | `comark`        | —                      | `comark: true` or `mdc: true` in headmatter                                                                                             | `comark: false` (default)      |
| `@slidev/addon-vue-jsx`       | `vue-jsx`       | —                      | `<script lang="jsx">` / `<script lang="tsx">` in slides, or `.jsx`/`.tsx` files in `components/`, `layouts/`, or `setup/`               | —                              |

You can also list any built-in addon explicitly in `addons` (by short ID or full package name) to force activation:

```yaml
---
addons:
  - mermaid
  - '@slidev/addon-katex'
---
```

In development mode, adding syntax or a `setup/*` file that activates a previously inactive built-in addon automatically restarts the dev server so the addon loads without manual intervention.

## Starter vs Full Demo Templates {#templates}

When scaffolding a new project with `create-slidev`:

- **`starter` (default)**: keeps dependencies lean by pre-installing only `@slidev/addon-anime` and `@slidev/addon-mermaid`. Add math, Monaco, TwoSlash, or CLI export whenever you need them.
- **`full-demo` (`--template full-demo`)**: pre-installs all optional official addons (`anime`, `mermaid`, `katex`, `typst`, `monaco`, `twoslash`, and `vueuse-motion`) to showcase every feature together.

## Optional Dependency Installer {#optional-dependencies}

Heavyweight official addons and power-user CLI/Vite features are declared as optional peer dependencies so projects that do not use them never download those packages:

- **Official addons**: `@slidev/addon-monaco`, `@slidev/addon-mermaid`, `@slidev/addon-katex`, `@slidev/addon-typst`, `@slidev/addon-twoslash`, `@slidev/addon-vueuse-motion`, `@slidev/addon-anime`, `@slidev/addon-comark`, `@slidev/addon-vue-jsx`
- **Exporting**: `@slidev/export` (for CLI PDF/PPTX/PNG/Markdown export and `download` / `ogImage: auto` builds; standalone HTML export works without it) and `pptxgenjs` (for Browser Exporter PPTX)
- **CLI / Vite tools**: `@slidev/mcp` (for <LinkInline link="features/mcp" />) and `vite-plugin-pwa` (for <LinkInline link="features/pwa" />)

When a required optional dependency is missing:

- **In development (`slidev`)**: Slidev keeps the dev server running and displays an in-app install dialog in the browser showing the package name, reason, and detected package manager command. Clicking **Install** runs the installation in your project (or globally when Slidev is installed globally) and restarts the dev server automatically.
- **In build or export (`slidev build` / `slidev export`)**: Slidev prompts interactively in the terminal to install the package before continuing.
- **In non-interactive environments (CI)**: Slidev prints the exact install command for your package manager and exits with a non-zero status so you can add the package to your project dependencies.

Addon authors can use `options.utils.importOptionalDependency` and `options.utils.requestOptionalDependency` inside `setup/vite-plugins.*` to participate in the same workflow. See <LinkInline link="guide/write-addon" />.
