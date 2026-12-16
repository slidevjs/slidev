---
name: cli
description: Slidev command-line interface reference
---

# CLI Commands

Slidev command-line interface reference.

## Dev Server

```bash
slidev [entry]
slidev slides.md
```

Options:
| Option | Default | Description |
|--------|---------|-------------|
| `--port` | 3030 | Server port |
| `--open` | false | Open browser |
| `--remote [password]` | - | Enable remote access |
| `--bind` | 0.0.0.0 | Bind address |
| `--base` | / | Base URL path |
| `--log` | warn | Log level |
| `--force` | false | Force optimizer re-bundle |
| `--inspect` | false | Enable Vite inspector _(requires optional `vite-plugin-inspect`)_ |
| `--theme` | - | Override theme |

Examples:
```bash
slidev --port 8080 --open
slidev --remote mypassword
slidev --base /talks/my-talk/
```

## Build

```bash
slidev build [entry]
```

Options:
| Option | Default | Description |
|--------|---------|-------------|
| `--out` | dist | Output directory |
| `--base` | / | Base URL for deployment |
| `--download` | false | Include PDF download |
| `--theme` | - | Override theme |
| `--without-notes` | false | Exclude presenter notes |
| `--router-mode` | - | Override `routerMode` (`hash` / `history` / `memory`) |
| `--serve` | false | Preview built output after building (single entry) |

Examples:
```bash
slidev build --base /my-repo/
slidev build --download --out public
slidev build --serve
slidev build slides1.md slides2.md  # Multiple builds
```

## Preview

```bash
slidev preview [entry]
```

Options:
| Option | Default | Description |
|--------|---------|-------------|
| `--out` | dist | Output directory |
| `--base` | auto | Base URL (inferred from built `index.html`, defaults to `/`) |
| `--port`, `-p` | 3030 | Server port |
| `--open`, `-o` | false | Open browser |
| `--remote` | false | Listen on `0.0.0.0` and print network URLs |

## Export

```bash
slidev export [entry]
```

> Static CLI formats (`pdf`, `png`, `pptx`, `pptx-editable`, `md`) require optional `@slidev/export` and `playwright-chromium`. `--format html` works without either.

Options:
| Option | Default | Description |
|--------|---------|-------------|
| `--output` | - | Output filename |
| `--format` | pdf | pdf / png / pptx / pptx-editable / md / html |
| `--timeout` | 30000 | Timeout per slide (ms) |
| `--range` | - | Slide range (e.g., 1,4-7) |
| `--dark` | false | Export dark mode |
| `--with-clicks` | false (true for PPTX) | Include click steps |
| `--with-toc` | false | PDF table of contents |
| `--tagged` / `--no-tagged` | true | Generate tagged (accessible) PDF |
| `--wait` | 0 | Wait ms before export |
| `--wait-until` | networkidle | Wait condition |
| `--omit-background` | false | Transparent background |
| `--executable-path` | - | Browser path |

Examples:
```bash
slidev export
slidev export --format pptx
slidev export --format png --range 1-5
slidev export --with-clicks --dark
slidev export --timeout 60000 --wait 2000
```

## Format

```bash
slidev format [entry]
```

Formats the slides markdown file.

## MCP Server

```bash
slidev mcp [entry]
```

Starts an MCP (Model Context Protocol) server over stdio for AI agents to inspect and edit the slides (requires optional `@modelcontextprotocol/server` and `zod`; dev server HTTP endpoint `http://localhost:<port>/__mcp` also requires `@modelcontextprotocol/node`). See [tool-mcp](tool-mcp.md).

## Migrate (v54 Optional Packages)

```bash
slidev migrate [entry..]
```

Scans slide entries (including `src:` imports), `package.json` scripts, and local `components/` / `layouts/` / `setup/` to detect and install missing v54 optional packages (`@slidev/addon-*`, `@slidev/export`, `pptxgenjs`, MCP deps, `vite-plugin-inspect`, `@vitejs/plugin-vue-jsx`, `@iconify-json/ph`). See [tool-builtin-addons](tool-builtin-addons.md).

Options:
| Option | Default | Description |
|--------|---------|-------------|
| `--dry-run` | false | Report missing packages and install command without installing |
| `--yes`, `-y` | false | Install missing packages without confirmation |
| `--dev` / `--no-dev` | true | Install as `devDependencies` (`--no-dev` for `dependencies`) |

## Theme Eject

```bash
slidev theme eject [entry]
```

Options:
| Option | Default | Description |
|--------|---------|-------------|
| `--dir` | theme | Output directory |
| `--theme` | - | Theme to eject |

Extracts theme to local directory for customization.

## npm Script Usage

In package.json:
```json
{
  "scripts": {
    "dev": "slidev",
    "build": "slidev build",
    "export": "slidev export"
  }
}
```

With arguments (note `--`):
```bash
npm run dev -- --port 8080 --open
npm run export -- --format pptx
```

## Boolean Options

```bash
slidev --open           # Same as --open true
slidev --no-open        # Same as --open false
```

## Install CLI Globally

```bash
npm i -g @slidev/cli
```
