---
depends:
  - guide/hosting
relates:
  - CLI build options: /builtin/cli#build
  - features/build-with-pdf
  - features/bundle-remote-assets
tags: [build, hosting]
description: |
  Build multiple slide decks in one command with scoped base paths and an auto-generated root index page.
---

# Multi-entry Build & Index Page

You can build multiple slide decks into a single publishable site by passing more than one markdown entry to `slidev build`:

```bash
slidev build intro.md workshop.md
```

Or using a shell glob pattern:

```bash
slidev build talks/*.md
```

Each entry is built into its own subdirectory under the output directory (default: `dist`), named after the file's basename without `.md` (for example `dist/intro/` and `dist/workshop/`).

When entries in different folders share a file name, the folders that differ are put in front of it. For example, `slidev build talks/*/slides.md` builds `talks/intro/slides.md` into `intro-slides/` and `talks/workshop/slides.md` into `workshop-slides/`. These names depend on which entries you build together.

## Automatic Root `index.html`

When `slidev build` receives more than one entry, Slidev automatically generates a self-contained `index.html` at the root of the output directory listing every built deck:

- Each card links to its built deck subdirectory and displays the resolved slide title (falling back to the deck basename when a deck has no title).
- The page uses Slidev's light and dark color scheme via `prefers-color-scheme` with no external network requests or runtime JavaScript.
- An existing `index.html` in the output directory is **never overwritten**, so a custom landing page is always preserved.

## Scoped `--base` Paths

When you pass `--base` (for example, when publishing to a subpath on GitHub Pages), Slidev automatically scopes both each deck's asset base and the links in the generated `index.html`:

```bash
slidev build intro.md workshop.md --base /talks/
```

This produces:

- `dist/intro/` with base `/talks/intro/`
- `dist/workshop/` with base `/talks/workshop/`
- `dist/index.html` linking to `/talks/intro/` and `/talks/workshop/`

When `--base` is omitted (or `./`), links in the generated `index.html` are relative (`./intro/`, `./workshop/`). Deck names with spaces or special characters are URL-encoded automatically.

## Opting Out

Pass `--no-index` if you do not want Slidev to generate the root `index.html`:

```bash
slidev build intro.md workshop.md --no-index
```
