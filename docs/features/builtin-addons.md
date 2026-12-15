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
tags: [addon, build]
description: |
  Auto-detected official addons and interactive installation for optional peer dependencies.
---

# Built-in Addons

Slidev organizes its core integrations as official built-in addons. Each addon activates automatically only when your deck uses it, keeping startup time and production bundles lean when features are unused.

To keep `@slidev/cli` fast and lightweight to install, heavyweight and optional official addons (`monaco`, `mermaid`, `katex`, `typst`, `twoslash`, `vueuse-motion`, `anime`) are **optional peer dependencies** rather than bundled by default. When your deck uses one that isn't installed yet, Slidev prompts you to install it automatically.

## Auto-Detected Addons {#auto-detected}

| Addon                         | Short ID        | Install        | Auto-activation triggers                                                                                                                | Opt-out                        |
| ----------------------------- | --------------- | -------------- | --------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------ |
| `@slidev/addon-monaco`        | `monaco`        | Optional peer  | `{monaco}`, `{monaco-diff}`, `{monaco-run}`, `{monaco-write}` blocks, `monaco` headmatter, or `setup/monaco.*` / `setup/code-runners.*` | `monaco: false`                |
| `@slidev/addon-mermaid`       | `mermaid`       | Optional peer  | `mermaid` code blocks, `<Mermaid>`, or `setup/mermaid.*` / `setup/mermaid-renderer.*`                                                   | —                              |
| `@slidev/addon-plantuml`      | `plantuml`      | Bundled        | `plantuml` code blocks or `<PlantUml>`                                                                                                  | —                              |
| `@slidev/addon-katex`         | `katex`         | Optional peer  | Inline/block LaTeX (`$...$`, `$$...$$`), `katex` code blocks, `<KaTexBlockWrapper>`, `katex` headmatter, or `setup/katex.*`             | `katex: false` / `math: false` |
| `@slidev/addon-typst`         | `typst`         | Optional peer  | `math: typst`, ` ```typst ` code blocks, `<TypstBlockWrapper>`, `typst` headmatter, or `setup/typst.*`                                  | `typst: false` / `math: katex` |
| `@slidev/addon-twoslash`      | `twoslash`      | Optional peer  | `twoslash` code/snippet blocks or `twoslash` headmatter                                                                                 | `twoslash: false`              |
| `@slidev/addon-pwa`           | `pwa`           | Bundled (thin) | `pwa: true`, `pwa: 'dev'`, or `pwa: 'build'` in headmatter _(requires optional `vite-plugin-pwa`)_                                      | `pwa: false` (default)         |
| `@slidev/addon-anime`         | `anime`         | Optional peer  | `v-anime` directive or `@slidev/addon-anime` imports in slides                                                                          | —                              |
| `@slidev/addon-vueuse-motion` | `vueuse-motion` | Optional peer  | `v-motion` directive in slides (soft-deprecated compatibility addon)                                                                    | —                              |
| `@slidev/addon-drawing`       | `drawing`       | Bundled        | Enabled by default (`drawings.enabled: true` / `'dev'` / `'build'`, or `drawings.persist` set)                                          | `drawings.enabled: false`      |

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

Heavyweight official addons and power-user CLI/Vite features are declared as optional peer dependencies so projects that do not use them never download those packages:

- **Official addons**: `@slidev/addon-monaco`, `@slidev/addon-mermaid`, `@slidev/addon-katex`, `@slidev/addon-typst`, `@slidev/addon-twoslash`, `@slidev/addon-vueuse-motion`, `@slidev/addon-anime`
- **Exporting**: `@slidev/export` (for CLI PDF/PPTX/PNG/Markdown export and `download` / `ogImage: auto` builds; standalone HTML export works without it) and `pptxgenjs` (for Browser Exporter PPTX)
- **CLI / Vite tools**: `@modelcontextprotocol/node`, `@modelcontextprotocol/server`, and `zod` (for <LinkInline link="features/mcp" />), `vite-plugin-inspect` (for `--inspect`), `@vitejs/plugin-vue-jsx` (for `.jsx`/`.tsx` Vue components), and `vite-plugin-pwa` (for <LinkInline link="features/pwa" />)

When a required optional dependency is missing:

- **In development (`slidev`)**: Slidev keeps the dev server running and displays an in-app install dialog in the browser showing the package name, reason, and detected package manager command. Clicking **Install** runs the installation in your project (or globally when Slidev is installed globally) and restarts the dev server automatically.
- **In build or export (`slidev build` / `slidev export`)**: Slidev prompts interactively in the terminal to install the package before continuing.
- **In non-interactive environments (CI)**: Slidev prints the exact install command for your package manager and exits with a non-zero status so you can add the package to your project dependencies.

Addon authors can use `options.utils.importOptionalDependency` and `options.utils.requestOptionalDependency` inside `setup/vite-plugins.*` to participate in the same workflow. See <LinkInline link="guide/write-addon" />.
