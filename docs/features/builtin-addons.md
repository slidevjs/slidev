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

Slidev ships its core integrations as official built-in addons bundled with `@slidev/cli`. Each addon activates automatically only when your deck uses it, keeping startup time and production bundles lean when features are unused.

## Auto-Detected Addons {#auto-detected}

| Addon                         | Short ID        | Auto-activation triggers                                                                                                                               | Opt-out                        |
| ----------------------------- | --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------ |
| `@slidev/addon-monaco`        | `monaco`        | `{monaco}`, `{monaco-diff}`, `{monaco-run}`, `{monaco-write}` blocks, `monaco` headmatter, or `setup/monaco.*` / `setup/code-runners.*`                | `monaco: false`                |
| `@slidev/addon-mermaid`       | `mermaid`       | `mermaid` code blocks, `<Mermaid>`, or `setup/mermaid.*` / `setup/mermaid-renderer.*`                                                                  | —                              |
| `@slidev/addon-plantuml`      | `plantuml`      | `plantuml` code blocks or `<PlantUml>`                                                                                                                 | —                              |
| `@slidev/addon-katex`         | `katex`         | Inline/block LaTeX (`$...$`, `$$...$$`), `katex` code blocks, `<KaTexBlockWrapper>`, `katex` headmatter, or `setup/katex.*`                            | `katex: false` / `math: false` |
| `@slidev/addon-typst`         | `typst`         | `math: typst`, ` ```typst ` code blocks, `<TypstBlockWrapper>`, `typst` headmatter, or `setup/typst.*` _(optional peer dependency)_                    | `typst: false` / `math: katex` |
| `@slidev/addon-twoslash`      | `twoslash`      | `twoslash` code/snippet blocks or `twoslash` headmatter                                                                                                | `twoslash: false`              |
| `@slidev/addon-pwa`           | `pwa`           | `pwa: true`, `pwa: 'dev'`, or `pwa: 'build'` in headmatter                                                                                             | `pwa: false` (default)         |
| `@slidev/addon-anime`         | `anime`         | `v-anime` directive or `@slidev/addon-anime` imports in slides _(optional peer dependency)_                                                            | —                              |
| `@slidev/addon-vueuse-motion` | `vueuse-motion` | `v-motion` directive in slides (soft-deprecated compatibility addon)                                                                                   | —                              |
| `@slidev/addon-drawing`       | `drawing`       | Enabled by default (`drawings.enabled: true` / `'dev'` / `'build'`, or `drawings.persist` set)                                                         | `drawings.enabled: false`      |
| `@slidev/addon-recording`     | `recording`     | Enabled in dev by default (`record: 'dev'` / `true` / `'build'`)                                                                                       | `record: false`                |
| `@slidev/addon-comark`        | `comark`        | `comark: true` or `mdc: true` in headmatter _(optional peer dependency)_                                                                               | `comark: false` (default)      |
| `@slidev/addon-vue-jsx`       | `vue-jsx`       | `<script lang="jsx">` / `<script lang="tsx">` in slides, or `.jsx`/`.tsx` files in `components/`, `layouts/`, or `setup/` _(optional peer dependency)_ | —                              |

You can also list any built-in addon explicitly in `addons` (by short ID or full package name) to force activation:

```yaml
---
addons:
  - mermaid
  - '@slidev/addon-katex'
---
```

In development mode, adding syntax or a `setup/*` file that activates a previously inactive built-in addon automatically restarts the dev server so the addon loads without manual intervention.

## Optional Dependency Installer {#optional-dependencies}

Some built-in and community addons rely on optional peer dependencies (such as [`vite-plugin-pwa`](https://vite-pwa-org.netlify.app/) for <LinkInline link="features/pwa" />) so projects that do not use the feature never download those packages.

When a required optional dependency is missing:

- **In development (`slidev`)**: Slidev keeps the dev server running and displays an in-app install dialog in the browser showing the package name, reason, and detected package manager command. Clicking **Install** runs the installation in your project (or globally when Slidev is installed globally) and restarts the dev server automatically.
- **In build or export (`slidev build` / `slidev export`)**: Slidev prompts interactively in the terminal to install the package before continuing.
- **In non-interactive environments (CI)**: Slidev prints the exact install command for your package manager and exits with a non-zero status so you can add the package to your project dependencies.

Addon authors can use `options.utils.importOptionalDependency` and `options.utils.requestOptionalDependency` inside `setup/vite-plugins.*` to participate in the same workflow. See <LinkInline link="guide/write-addon" />.
