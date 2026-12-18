---
depends:
  - guide/syntax
  - guide/ui
relates:
  - features/importing-slides
  - features/vscode-extension
  - custom/config-shortcuts
tags: [syntax, navigation, overview]
description: |
  Organize slides into a 2D grid with nested vertical sub-slides using `nested: true` frontmatter or `src:` imports.
---

# Nested Slides (2D Grid)

Arrange slides into a two-dimensional grid where top-level topics advance horizontally across columns and detailed sub-slides stack vertically underneath their parent slide. Decks without nested slides keep the standard linear UI and navigation unchanged.

## Syntax {#syntax}

Set `nested: true` in a slide's YAML frontmatter to place it in the next row of the current column. A regular slide without `nested: true` starts a new column.

<!-- eslint-skip -->

```md
# Preparing the lab

Set up the tools and sample inputs.

---
nested: true
---

# Check the environment

Run the sample with a known input.

---
nested: true
layout: center
---

# Expected output

---

# Working through a sample

Follow an input through the program.

---
nested: true
---

# Trace the result
```

## File-Level Nesting with `src:` {#file-level-nesting}

Combine `nested: true` with `src:` (see <LinkInline link="features/importing-slides" />) to nest an entire imported Markdown file under the current column:

<!-- eslint-skip -->

```md
# Architecture Overview

---
src: ./deep-dive.md
nested: true
---

---

# Next Topic
```

Every slide loaded from `./deep-dive.md` stacks vertically beneath `# Architecture Overview`. This also works with `#range` suffixes and glob patterns (such as `src: ./deep-dive/*.md`). Imported files without `nested: true` on the `src:` stub can still declare `nested: true` on their own inner slides.

## Navigation {#navigation}

When a deck contains at least one nested slide, 2D navigation activates automatically:

| Keys                                                                                                                                               | Behavior                                                                                        |
| -------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| <kbd>right</kbd> / <kbd>left</kbd>                                                                                                                 | Move to the top slide of the next / previous column                                             |
| <kbd>down</kbd> / <kbd>up</kbd>                                                                                                                    | Move to the next / previous nested slide within the current column                              |
| <kbd>space</kbd> / <kbd>shift</kbd>+<kbd>space</kbd>, <kbd>pageDown</kbd> / <kbd>pageUp</kbd>, <kbd>shift</kbd>+<kbd>right</kbd> / <kbd>left</kbd> | Step linearly through every click and nested slide so single-button clickers never skip content |

In the navigation bar, four directional buttons (<carbon-arrow-left class="inline-icon-btn"/> <carbon-arrow-right class="inline-icon-btn"/> <carbon-arrow-up class="inline-icon-btn"/> <carbon-arrow-down class="inline-icon-btn"/>) and a `column.row` position badge (such as `1.2`) replace the standard linear arrows.

Custom shortcuts can call `goLeft()`, `goRight()`, `goUp()`, and `goDown()` via [Configure Shortcuts](/custom/config-shortcuts).

## Transitions {#transitions}

In a 2D grid, the `slide-*` transitions follow the direction of the movement, as in Reveal.js: moving between columns slides horizontally, moving between nested slides in a column slides vertically. When a move changes both the column and the row (for example, jumping to a slide through a link), the horizontal transition is used. Other transitions, such as `fade` or custom ones, are not changed.

## Overview Views {#overview-views}

### Quick Overview (<kbd>o</kbd>)

Quick Overview switches to a 2D column-and-row grid showing parent slides across the top and nested slides stacked beneath them, with full 4-way arrow key navigation.

![2D Quick Overview grid](/screenshots/nested-slides-quick-overview.png)

### Overview Page (`/overview`)

The `/overview` page keeps the vertical slide-and-notes layout while indenting nested slides in both the main list and the left navigation rail, showing the column count in the summary bar and preserving `#slide-N` URL hash links.

![Indented Overview page with nested slides](/screenshots/nested-slides-overview.png)

## VS Code Support {#vscode-support}

The <LinkInline link="features/vscode-extension" /> recognizes nested slides in three places:

- **Frontmatter schema:** YAML autocomplete and validation for `nested: true`.
- **Inline annotations:** Slide dividers display the `(column.row)` grid coordinate next to the slide number (for example `#2 (1.2)`).
- **Slides Tree View:** Nested slides are grouped as children under their parent slide.
