---
name: builtin-addons
description: Bundled vs optional official addons, on-demand installation, and v54 migration
---

# Built-in & Optional Official Addons (v54)

Slidev v54 splits official integrations into **bundled** (lightweight) and **optional peer dependencies** (opt-in, auto-detected) to cut minimal `@slidev/cli` install size from 544 MiB to ~138 MiB.

## Bundled Official Addons

Included with `@slidev/cli` by default:

| Addon | ID | Purpose |
| --- | --- | --- |
| `@slidev/addon-drawing` | `drawing` | Real-time slide drawing (`drauu`) |
| `@slidev/addon-plantuml` | `plantuml` | PlantUML diagrams |
| `@slidev/addon-pwa` | `pwa` | Offline PWA precaching (requires optional `vite-plugin-pwa`) |
| `@slidev/addon-recording` | `recording` | Presentation recording & camera overlay |

## Optional Official Addons

Auto-detected when used; prompts in browser (`OptionalDepPrompt` in dev) or terminal (`build`/`export`), or prints the install command in CI:

| Addon | ID | Trigger | Pre-installed in |
| --- | --- | --- | --- |
| `@slidev/addon-anime` | `anime` | `v-anime`, `@slidev/addon-anime` (recommended) | `starter`, `full-demo` |
| `@slidev/addon-mermaid` | `mermaid` | ` ```mermaid `, `<Mermaid>` | `starter`, `full-demo` |
| `@slidev/addon-katex` | `katex` | `$...$`, `$$...$$`, ` ```katex ` | `full-demo` |
| `@slidev/addon-typst` | `typst` | `math: typst`, ` ```typst ` | `full-demo` |
| `@slidev/addon-monaco` | `monaco` | `{monaco}`, `{monaco-run}`, `{monaco-diff}`, `{monaco-write}` | `full-demo` |
| `@slidev/addon-twoslash` | `twoslash` | ` ```ts twoslash ` | `full-demo` |
| `@slidev/addon-comark` | `comark` | `comark: true` / `mdc: true` | — |
| `@slidev/addon-vueuse-motion` | `vueuse-motion` | `v-motion` (soft-deprecated) | `full-demo` |

## Other Optional Packages (v54)

- **CLI export (`pdf`/`pptx`/`png`/`md`, `export-notes`, `download`, `ogImage: auto`)**: `@slidev/export` + `playwright-chromium` (`--format html` needs neither)
- **Browser Exporter PPTX**: `pptxgenjs`
- **MCP server**: `@modelcontextprotocol/node` + `@modelcontextprotocol/server` + `zod` (or `@modelcontextprotocol/server` + `zod` for stdio-only `slidev mcp`)
- **Vue JSX/TSX (`.jsx`/`.tsx`)**: `@vitejs/plugin-vue-jsx`
- **Phosphor icons (`i-ph:*` / `<ph-* />`)**: `@iconify-json/ph`
- **Removed in v54 (`--inspect`)**: Configure `@vitejs/devtools` (or `vite-plugin-inspect`) directly in `vite.config.ts` instead.

## Migrating Existing Projects (`slidev migrate`)

```bash
pnpm slidev migrate           # Scan & interactively install missing v54 packages
pnpm slidev migrate --dry-run # Preview findings & install command
pnpm slidev migrate --yes     # Install without confirmation (CI / scripts)
```

- Scans entries (including `src:` imports), `package.json` scripts, and local `components/` / `layouts/` / `setup/`.
- Use `--no-dev` to install into `dependencies` instead of `devDependencies`.
- New projects: `pnpm create slidev` scaffolds `starter` (`anime` + `mermaid`); pass `--template full-demo` for all showcase addons.
