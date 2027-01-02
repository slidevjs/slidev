---
outline: deep
---

# Exporting

Usually the slides are displayed in a web browser, but you can also export them to PDF, PPTX, PNG, Markdown, or standalone HTML files for sharing or printing. This feature is available through the CLI command [`slidev export`](../builtin/cli#export).

Static exports (PDF, PPTX, PNG, Markdown) do not preserve interactivity. Use standalone HTML to share an interactive presentation as a single file, or build and host your slides as a web application. See [Building and Hosting](./hosting) for more information.

## The Browser Exporter <Badge> Recommended </Badge> {#browser}

> Available since v0.50.0-beta.11

Slidev provides a UI in the browser for exporting your slides. You can access it by clicking the "Export" button in "More options" menu in the [navigation bar](./ui#navigation-bar), or go to `http://localhost:<port>/export` directly.

In the UI, you can export the slides as PDF, or capture the slides as images and download them as a PPTX file or a `.tar.gz` archive of PNGs. Editable PPTX is only available via the [CLI](#editable-pptx). Exporting PPTX from the browser requires the optional [`pptxgenjs`](https://npmjs.com/package/pptxgenjs) package (Slidev will prompt to install it in dev mode if missing; see <LinkInline link="features/builtin-addons#optional-dependencies" />).

Note that browsers other than **modern Chromium-based browsers** may not work well with the exporting UI. If you encounter any issues, please try use the CLI instead.

> The following content of this page is for the CLI only.

## The CLI {#cli}

Exporting to PDF, PPTX, PNG, or Markdown relies on `@slidev/export` and [Playwright](https://playwright.dev) for rendering the slides (standalone HTML export works without either package). Both `@slidev/export` and [`playwright-chromium`](https://npmjs.com/package/playwright-chromium) are optional peer dependencies — Slidev prompts to install them on demand, or you can install them in your project upfront:

::: code-group

```bash [pnpm]
$ pnpm add -D @slidev/export playwright-chromium
```

```bash [npm]
$ npm i -D @slidev/export playwright-chromium
```

```bash [yarn]
$ yarn add -D @slidev/export playwright-chromium
```

```bash [bun]
$ bun add -D @slidev/export playwright-chromium
```

```bash [deno]
$ deno add -D npm:@slidev/export npm:playwright-chromium
```

```bash [vlt]
$ vlt install -D @slidev/export playwright-chromium
```

:::

## Formats

### Standalone HTML

Export the presentation as a single self-contained HTML file that can be opened directly in a browser without a server or Playwright:

```bash
$ slidev export --format html
$ slidev export --format html --output presentation.html
```

Standalone HTML uses the production Vite build pipeline to inline JavaScript, CSS, and local assets into one `.html` file with hash routing, keeping click animations and Vue components interactive. Slides marked `export: false` are excluded.

### PDF

After installing `playwright-chromium` as described above, you can export your slides to PDF using the following command:

```bash
$ slidev export
```

By default, the PDF will be placed at `./slides-export.pdf`.

Slidev generates **tagged (accessible) PDFs** by default, preserving semantic structure such as headings, lists, links, and image `alt` text for screen readers. Pass `--no-tagged` if you want to disable PDF tagging (for example, to produce a slightly smaller untagged PDF). Note that `--per-slide` does not preserve PDF accessibility tags when merging per-slide pages.

### PPTX

Slidev can also export your slides as a PPTX file:

```bash
$ slidev export --format pptx
```

Note that all the slides in the PPTX file will be exported as images, so the text will not be selectable. Presenter notes will be conveyed into the PPTX file on a per-slide basis.

In this mode, the `--with-clicks` option is enabled by default. To disable it, pass `--with-clicks false`.

### Editable PPTX

If the recipient needs to edit the deck rather than only present it, export it with native shapes instead of pictures:

```bash
$ slidev export --format pptx-editable
```

The slides are measured in the browser and rebuilt as PowerPoint shapes, so text is selectable and editable, boxes can be moved and recolored, and presenter notes are carried over as usual. This does not replace `--format pptx`, which stays the most visually faithful option.

What stays a picture: anything PowerPoint has no equivalent for. That includes SVG (so Mermaid diagrams and icons), `<canvas>`, `<iframe>`, videos, KaTeX formulas, CSS gradients, `filter`, `backdrop-filter`, `mix-blend-mode` and `clip-path`. Only the element concerned becomes a picture, not the whole slide.

If a slide cannot be rebuilt safely, or ends up mostly pictures anyway, it falls back to the same image export used by `--format pptx`, for that slide alone, and the reason is printed.

Worth knowing before you send the file on:

- A `.pptx` names fonts, it does not embed them. The export prints which font families it referenced; recipients need those installed or PowerPoint will substitute.
- PowerPoint does not measure text exactly as a browser does, so a long paragraph may wrap onto a different number of lines.
- Decorations a theme draws with `::before` or `::after` in normal flow are left out, and the export lists them. Code block line numbers are one of these: they come from a CSS counter, which has no text and no box that a computed style can report.

Like `--format pptx`, this exports one slide per click step unless you pass `--with-clicks false`. `--per-slide` is not supported with it.

### PNGs and Markdown

When passing in the `--format png` option, Slidev will export PNG images for each slide instead of a PDF:

```bash
$ slidev export --format png
```

You can also compile a markdown file composed of compiled png using `--format md`:

```bash
$ slidev export --format md
```

## Presenter Notes {#presenter-notes}

To print your presenter notes separately from the slides, use [`slidev export-notes`](../builtin/cli#export-notes). Install `@slidev/export` and `playwright-chromium` as described in the [CLI setup](#cli).

```bash
$ slidev export-notes
```

By default, this creates `./slides-export-notes.pdf` as a tagged (accessible) PDF. The PDF includes the notes, slide titles, and slide numbers for slides with notes. Slides without notes and slide previews are not included. Pass `--no-tagged` to disable PDF tagging.

To use a different entry file or output filename:

```bash
$ slidev export-notes talk.md --output speaker-notes.pdf
```

### Hide Click Badges

To hide the numbered badges for [click markers](../features/click-marker) in the notes PDF while keeping the note text, add this CSS rule to `style.css` next to `slides.md`:

```css
.slidev-note:not(.slidev-note-with-clicks) .slidev-note-click-mark {
  display: none;
}
```

The rule applies wherever notes render without click tracking, including the `export-notes` print view. Presenter and Notes (`/notes`) keep their live click cues. In development, [Source mode](../features/notes-rendered-source) shows the original markers, such as `[click]` and `[click:7]`.

Keep the rule outside `@media print` because `export-notes` uses screen styles to generate the PDF.

## Options

Here are some common options you can use with the `slidev export` command. For a full list of options, see the [CLI documentation](../builtin/cli#export).

### Export Clicks Steps

By default, Slidev exports one page per slide with clicks animations disabled (except for PPTX formats, which export one slide per click step). If you want to export slides with multiple steps into multiple pages, pass the `--with-clicks` option:

```bash
$ slidev export --with-clicks
```

To exclude individual slides from exports or choose the exported click steps per slide, use the `export` option in their frontmatter:

<LinkCard link="features/slide-export" />

### Output Filename

You can specify the output filename with the `--output` option:

```bash
$ slidev export --output my-pdf-export
```

Or in the headmatter configuration:

```yaml
---
exportFilename: my-pdf-export
---
```

### Export with Range

By default, all slides in the presentation are exported. If you want to export a specific slide or a range of slides you can set the `--range` option and specify which slides you would like to export:

```bash
$ slidev export --range 1,6-8,10
```

This option accepts both specific slide numbers and ranges. The example above would export slides 1,6,7,8 and 10.

### Multiple Exports

You can also export multiple slides at once:

```bash
$ slidev export slides1.md slides2.md
```

Or (only available in certain shells):

```bash
$ slidev export *.md
```

In this case, each input file will generate its own PDF file.

### Dark Mode

In case you want to export your slides using the dark version of the theme, use the `--dark` option:

```bash
$ slidev export --dark
```

### Timeouts

For big presentations, you might want to increase the Playwright timeout with `--timeout`:

```bash
$ slidev export --timeout 60000
```

### Wait

Some parts of your slides may require a longer time to render. You can use the `--wait` option to have an extra delay before exporting:

```bash
$ slidev export --wait 10000
```

There is also a `--wait-until` option to wait for a state before exporting each slide. If you keep encountering timeout issues, you can try setting this option:

```bash
$ slidev export --wait-until none
```

Possible values:

- `'networkidle'` - (_default_) consider operation to be finished when there are no network connections for at least `500` ms. This is the safest, but may cause timeouts.
- `'domcontentloaded'` - consider operation to be finished when the `DOMContentLoaded` event is fired.
- `'load'` - consider operation to be finished when the `load` event is fired.
- `'none'` - do not wait for any event.

::: warning
When specifying values other than `'networkidle'`, please make sure the printed slides are complete and correct. If some contents are missing, you may need to use the `--wait` option.
:::

### Executable Path

Chromium may miss some features like codecs that are required to decode some videos. You can set the browser executable path for Playwright to your Chrome or Edge using `--executable-path`:

```bash
$ slidev export --executable-path [path_to_chromium]
```

With `--executable-path`, you can install `playwright-core` alongside `@slidev/export` instead of `playwright-chromium`. Slidev uses it as a fallback if `playwright-chromium` is not available. This lets you use your own compatible browser without downloading Playwright's Chromium. Without `--executable-path`, use `playwright-chromium` as described [above](#cli).

```bash
$ slidev export --format png --executable-path /path/to/browser
```

### PDF Outline

> Available since v0.36.10

You can generate the PDF outline by passing the `--with-toc` option:

```bash
$ slidev export --with-toc
```

### Omit Background

When exporting to PNGs, you can remove the default browser background by passing `--omit-background`:

```bash
$ slidev export --omit-background
```

The default browser background is the white background visible on all browser windows and is different than other backgrounds applied throughout the application using CSS styling. [See Playwright docs](https://playwright.dev/docs/api/class-page#page-screenshot-option-omit-background). You will then need to apply additional CSS styling to the application to reveal the transparency.

Here is a basic example that covers all backgrounds in the application:

```css
* {
  background: transparent !important;
}
```

## Programmatic Export (`@slidev/export`) {#programmatic}

The CLI export engine is published as a standalone package, [`@slidev/export`](https://www.npmjs.com/package/@slidev/export), with `playwright-chromium` as an optional peer dependency. It exports `exportSlides`, `exportNotes`, and `getExportOptions` if you want to invoke Slidev's PDF, PNG, PPTX, Editable PPTX, or Markdown exporter from custom Node scripts.

When exporting to PNG (`format: 'png'`), pass `onPngFrame` to receive each image's filename, 1-based slide number, and rendered click step (`ExportPngFrame`) in export order:

```ts
import type { ExportPngFrame } from '@slidev/export'
import { exportSlides } from '@slidev/export'

const frames: ExportPngFrame[] = []
await exportSlides({
  // ...options
  format: 'png',
  onPngFrame: frame => frames.push(frame),
})
// frames: [{ file: '2.png', slideNo: 2, click: 3 }, { file: '004-01.png', slideNo: 4, click: 0 }, ...]
```

## Troubleshooting

### Missing Content or Animation not Finished

If you find that some content is missing or the animations are not finished in the exported PDF, you can try adding a wait time before exporting each slide:

```bash
$ slidev export --wait 1000
```

### Broken Emojis

If the PDF or PNG are missing Emojis, you are likely missing required fonts (such as. e.g. [Google's _Noto Emoji_](https://fonts.google.com/noto/specimen/Noto+Emoji)) in your environment.

This can affect e.g. CI/CD-like in-container sort of Linux environments. It can be fixed e.g. like this:

```bash
$ curl -L --output NotoColorEmoji.ttf https://github.com/googlefonts/noto-emoji/raw/main/2D/fonts/NotoColorEmoji.ttf
$ sudo mv NotoColorEmoji.ttf /usr/local/share/fonts/
$ fc-cache -fv
```

### Wrong Context in Global Layers

See the tip in <https://sli.dev/features/global-layers>.
