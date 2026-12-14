---
depends:
  - guide/syntax
  - guide/ui
relates:
  - features/importing-slides
  - features/vscode-extension
tags: [syntax, navigation, overview]
description: |
  Organize slides into a 2D grid with nested vertical sub-slides using `--- nested` or `nested: true`.
---

# Nested Slides (2D Grid)

Arrange slides into a two-dimensional grid where top-level topics advance horizontally across columns and detailed sub-slides stack vertically underneath their parent slide. Decks without nested slides keep the standard linear UI and navigation unchanged.

## Syntax

Use `--- nested` on its own line to place a slide in the next row of the current column. Leave a blank line before the slide content. A regular `---` separator starts a new column.

<!-- eslint-skip -->

```md {5,11,17}
# Preparing the lab

Set up the tools and sample inputs.

--- nested

# Check the environment

Run the sample with a known input.

---

# Working through a sample

Follow an input through the program.

--- nested

# Trace the result
```

To configure frontmatter on a nested slide, place YAML directly after `--- nested` and close it with `---`:

<!-- eslint-skip -->

```md
--- nested
title: More detail
layout: center
---

# Nested Slide
```

You can also mark a slide as nested in regular frontmatter with `nested: true`:

```md
---
nested: true
---

# Nested Slide
```

When combined with `src:` slide imports (`nested: true` or `--- nested`), every imported slide is nested into the current column.

## Navigation

When a deck contains nested slides, 2D navigation activates automatically:

- **Keyboard:** <kbd>right</kbd> / <kbd>left</kbd> move between columns (starting at the top slide of each column), while <kbd>down</kbd> / <kbd>up</kbd> move through nested slides within the current column.
- **Linear traversal:** <kbd>space</kbd>, <kbd>shift</kbd> + <kbd>space</kbd>, <kbd>pageDown</kbd> / <kbd>pageUp</kbd>, and <kbd>shift</kbd> + <kbd>right</kbd> / <kbd>left</kbd> still step linearly through every click and nested slide so single-button clickers never skip content.
- **Navigation bar:** Four-way directional buttons (<carbon-arrow-left class="inline-icon-btn"/> <carbon-arrow-right class="inline-icon-btn"/> <carbon-arrow-up class="inline-icon-btn"/> <carbon-arrow-down class="inline-icon-btn"/>) and a `column.row` position badge (such as `2.1`) replace the linear arrows.

Custom shortcuts can also call `goLeft`, `goRight`, `goUp`, and `goDown` via [shortcut configuration](/custom/config-shortcuts).

## Overview Views

- **Quick Overview (<kbd>o</kbd>):** Switches to a 2D column-and-row grid showing parent slides across the top and nested slides stacked beneath them, with full 4-way arrow key navigation.
- **Overview Page (`/overview`):** Keeps the vertical slide-and-notes list while indenting nested slides in both the main list and the left navigation rail, preserving generous space for speaker notes and `#slide-N` URL hash links.
