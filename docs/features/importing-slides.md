---
relates:
  - features/frontmatter-merging
  - features/nested-slides
tags: [syntax]
description: |
  Split your `slides.md` into multiple files for better reusability and organization.
---

# Importing Slides

You can split your `slides.md` into multiple files for better reusability and organization. To do this, you can use the `src` frontmatter option to specify the path to the external markdown file. For example:

::: code-group

<!-- eslint-skip -->

```md [./slides.md]
# Title

This is a normal page

---
src: ./pages/toc.md // [!code highlight]
---

<!-- this page will be loaded from './pages/toc.md' -->

Contents here are ignored

---

# Page 4

Another normal page

---
src: ./pages/toc.md   # Reuse the same file // [!code highlight]
---
```

```md [./pages/toc.md]
# Table of Contents

Part 1

---

# Table of Contents

Part 2
```

:::

## Importing Specific Slides

To reuse some of the slides inside another Markdown file, you can use the hash part of the import path:

```md
---
src: ./another-presentation.md#2,5-7
---
```

This will import the slides 2, 5, 6, and 7 from `./another-presentation.md`.

## Importing with Glob Patterns

You can import multiple Markdown files at once using glob patterns (`*`, `?`, `[...]`, `{...}`) in `src`:

```md
---
src: ./pages/*.md
---
```

Matched files are sorted in natural numeric order (so `2-intro.md` comes before `10-end.md`), and the importing file itself is automatically excluded if matched by a broad pattern like `*.md`. Glob imports also work with `#range` suffixes, `nested: true` (<LinkInline link="features/nested-slides" />), and frontmatter merging.

## Frontmatter Merging

Frontmatter next to `src` applies to every slide imported from that file. To configure only its first slide, put the frontmatter in the imported file itself. See the following page for examples and merge priority:

<LinkCard link="features/frontmatter-merging" />
