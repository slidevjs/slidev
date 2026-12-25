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

## Previewing Multiple Decks

Add `--serve` to preview decks that share one output directory. The server starts after all decks build successfully.

```bash
slidev build intro.md workshop.md --base /talks/ --serve
```

Open `/talks/` on the printed local server to choose a deck. With history routing, you can also open or refresh `/talks/workshop/2` to see the second slide of Workshop. Use `build --serve` for these deep links because only the build knows which decks to serve.

To preview at the site root, pass `--base /` explicitly. Omitting `--base` can leave both decks looking for scripts under `/assets/` even though each deck has its own assets directory.

## Opting Out

Pass `--no-index` if you do not want Slidev to generate the root `index.html`:

```bash
slidev build intro.md workshop.md --no-index
```

With `--serve`, an existing custom homepage is still served. If there is no homepage, the site root returns 404 and you can open each deck directly.
