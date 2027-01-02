---
name: exporting
description: Export presentations to PDF, PPTX, PNG, Markdown, or standalone HTML
---

# Exporting Slides

Export presentations to PDF, PPTX, PNG, Markdown, or standalone HTML.

## Browser Exporter

Access at `http://localhost:3030/export`:
- Select format and options
- Preview and download
- PPTX here is image-based and requires optional `pptxgenjs` (`pnpm add -D pptxgenjs`; Slidev prompts in dev mode if missing); PDF and `PNGs.gz` work without it; use the CLI for `pptx-editable`

## CLI Export

Static CLI exports (`pdf`, `png`, `pptx`, `pptx-editable`, `md`) use optional `@slidev/export` and `playwright-chromium` by default (standalone `--format html` needs neither):
```bash
pnpm add -D @slidev/export playwright-chromium
```

### Standalone HTML Export

```bash
slidev export --format html
slidev export --format html --output presentation.html
```

Bundles JavaScript, CSS, and local assets into a single interactive HTML file with hash routing that opens directly in a browser without a server, `@slidev/export`, or Playwright. Slides with `export: false` are excluded.

### PDF Export

```bash
slidev export
slidev export --output my-slides.pdf
slidev export --no-tagged              # Disable tagged (accessible) PDF output
```

Generates **tagged (accessible) PDFs** by default (`--tagged`). Note: `--per-slide` does not preserve PDF accessibility tags.

### PowerPoint Export

```bash
slidev export --format pptx           # each slide as an image
slidev export --format pptx-editable  # native shapes, selectable text
```

`pptx-editable` measures the rendered slides and rebuilds them as PowerPoint shapes. SVG (including Mermaid), canvas, iframes, KaTeX formulas, gradients and CSS filters stay pictures, and any slide that cannot be rebuilt falls back to the image export on its own. Fonts are named, not embedded. `--per-slide` is not supported with it.

### PNG Export

```bash
slidev export --format png
slidev export --format png --range 1-5
```

### Markdown Export

```bash
slidev export --format md
```

## Export Options

### With Click Steps

Export each click as separate page (default for PPTX formats):
```bash
slidev export --with-clicks
```

### Dark Mode

```bash
slidev export --dark
```

### Slide Range

```bash
slidev export --range 1,4-7,10
```

### Table of Contents

PDF with clickable outline:
```bash
slidev export --with-toc
```

### Timeout

For slow-rendering slides:
```bash
slidev export --timeout 60000
```

### Wait

Wait before capture:
```bash
slidev export --wait 2000
```

### Wait Until

Wait condition:
```bash
slidev export --wait-until networkidle   # Default
slidev export --wait-until domcontentloaded
slidev export --wait-until load
slidev export --wait-until none
```

### Transparent Background

```bash
slidev export --omit-background
```

### Custom Browser

```bash
slidev export --executable-path /path/to/chrome
```

For an explicit browser path, Slidev falls back to `playwright-core` if `playwright-chromium` is unavailable. The default browser still requires `playwright-chromium`.

```bash
pnpm add -D @slidev/export playwright-core
slidev export --format png --executable-path /path/to/browser
```

## Headmatter Options

```yaml
---
exportFilename: my-presentation
download: true              # Add download button in build
export:
  format: pdf
  timeout: 30000
  withClicks: false
---
```

## Troubleshooting

### Missing Content

Increase wait time:
```bash
slidev export --wait 3000 --timeout 60000
```

### Wrong Global Layer State

Use `--per-slide` (not supported with `pptx-editable`) or use `slide-top.vue` instead of `global-top.vue`.

### Broken Emojis

Use system fonts or install emoji font on server.

### CI/CD Export

Install playwright browsers:
```bash
npx playwright install chromium
```
