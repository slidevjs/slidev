---
depends:
  - guide/exporting
  - guide/animations#click-animation
relates:
  - CLI export options: /builtin/cli#export
  - Headmatter export options: /custom/#headmatter
tags: [export, animation]
description: |
  Exclude slides from exports or choose which click steps of a slide are exported.
---

# Per-Slide Export Options

By default, Slidev exports every slide as a single page in its final state, and with the `--with-clicks` option as one page per click step. You can customize this for individual slides (or across the whole deck via headmatter / `defaults`) using the `export` frontmatter option:

<!-- eslint-skip -->

```md
---
export: false
---

# Excluded from exports (PDF, PPTX, PNG, Markdown, and PDF TOC)

---
export: true
---

# Included in exports with default click behavior (can opt back in when headmatter sets `export: false`)

---
export:
  clicks: false
---

# One page in the final state, even with `--with-clicks`

---
export:
  clicks: true
---

# One page per click step, even without `--with-clicks`

---
export:
  clicks: [0, 2, 4]
---

# One page each for click 0, 2, and 4

---
export:
  clicks: '0,2-4,last'
---

# Clicks 0, 2, 3, 4, plus a page for the final state
```

`export.clicks` accepts `true`, `false`, an array of steps, or a range string following the syntax of the `--range` option: single clicks, ranges like `2-4`, and open ranges like `6-` up to the final state. `last` stands for the final state regardless of the slide's total clicks, and steps outside the slide's click range are clamped to it.

Per-slide `export` overrides headmatter or `defaults.export`:

- Per-slide `export: false` always excludes the slide, even when `--with-clicks` or headmatter `export: { clicks: true }` is set.
- Per-slide `export: true` overrides headmatter `export: false` and falls back to the CLI `--with-clicks` option.
- Per-slide `export: { clicks: ... }` overrides headmatter `export: false` or merges over headmatter `export: { ... }`.

Slides without `export.clicks` follow the `--with-clicks` option of the CLI, or the `withClicks` field of the `export` option in the headmatter:

<LinkCard link="guide/exporting#export-clicks-steps" />
