---
relates:
  - Comark Syntax: https://comark.dev/syntax/markdown
  - '@comark/markdown-it': https://github.com/comarkdown/comark
since: v0.43.0
tags: [syntax, styling]
description: |
  A powerful syntax to enhance your markdown content with components and styles.
---

# Comark Syntax

Slidev supports optional [Comark Syntax](https://comark.dev/syntax/markdown) (formerly known as MDC, Markdown Components) through the opt-in official `@slidev/addon-comark` addon, powered by [`@comark/markdown-it`](https://github.com/comarkdown/comark).

`@slidev/addon-comark` is an **optional peer dependency** of `@slidev/cli`, so decks that do not use Comark never install it. Install it in your project:

```bash
pnpm add -D @slidev/addon-comark
```

Or enable `comark: true` (or legacy `mdc: true`) in your headmatter directly — if `@slidev/addon-comark` is not installed yet, Slidev will prompt to install it automatically (in-app dialog in `slidev` dev mode, CLI prompt in `slidev build` / `slidev export`):

```mdc
---
comark: true
---

This is a [red text]{style="color:red"} :inline-component{prop="value"}

![](/image.png){width=500px lazy}

::block-component{prop="value"}
The **default** slot
::
```

Learn more about [Comark Syntax](https://comark.dev/syntax/markdown).
