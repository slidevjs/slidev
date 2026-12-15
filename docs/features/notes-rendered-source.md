---
depends:
  - guide/syntax#notes
  - guide/ui#presenter-mode
relates:
  - features/click-marker
  - features/clicker-mode
tags: [notes, presenter, codeblock]
description: |
  View presenter notes as rendered Markdown or as syntax-highlighted source, with Shiki-highlighted code blocks in both.
---

# Notes: Rendered & Source

Presenter and notes views render slide notes with syntax-highlighted fenced code blocks and let you switch between two views:

- **Rendered** - rendered Markdown with Shiki-highlighted code blocks (default).
- **Source** - raw Markdown source highlighted with Shiki.

Code blocks in notes use the presentation's configured Shiki themes (`vitesse-light` / `vitesse-dark` by default, customizable via `setup/shiki.ts`) and wrap long lines instead of scrolling horizontally.

````md
<!--
## Slide notes

```ts
const timing = useTiming()
console.log(timing.value)
```
-->
````

### Rendered

![Presenter notes in Rendered mode](/screenshots/notes-rendered.png)

### Source

![Presenter notes in Source mode](/screenshots/notes-source.png)
