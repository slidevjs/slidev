---
depends:
  - features/builtin-addons
relates:
  - features/latex
  - custom/config-fonts
  - Typst: https://typst.app/
tags: [codeblock, syntax, addon]
description: |
  Opt-in Typst math and diagram rendering powered by `@slidev/addon-typst`.
---

# Typst

Slidev provides official, opt-in [Typst](https://typst.app/) support through `@slidev/addon-typst`, covering both **Typst math** (`$...$` / `$$...$$` as an alternative to <LinkInline link="features/latex" />) and **fenced ` ```typst ` code blocks** for diagrams, plots, and Typst packages such as CeTZ and Fletcher.

## Opt-in Installation

Because the native Typst compiler (`@myriaddreamin/typst-ts-node-compiler`) ships a ~50 MB platform binary, `@slidev/addon-typst` is an **optional built-in addon** — decks that do not use Typst never download it.

When Slidev detects `math: typst`, a ` ```typst ` code block, `typst` headmatter, or `setup/typst.ts` and `@slidev/addon-typst` is not installed yet:

- **In `slidev` (dev mode)**: Slidev keeps the dev server running and displays an in-app install dialog in the browser to install `@slidev/addon-typst` with your detected package manager and restart automatically.
- **In `slidev build` / `slidev export`**: Slidev prompts interactively in the terminal to install `@slidev/addon-typst`.
- **In CI / non-interactive environments**: install it ahead of time as a dev dependency:

```bash
pnpm add -D @slidev/addon-typst
```

See <LinkInline link="features/builtin-addons#optional-dependencies" /> for details. `@slidev/addon-typst` is also pre-installed in the `full-demo` template alongside `@slidev/addon-katex`.

## Typst Math (`math: typst`)

To write `$...$` and `$$...$$` equations in Typst syntax instead of LaTeX/KaTeX, set `math: typst` in your [headmatter](/custom/#headmatter):

```yaml
---
math: typst
---
```

You can also set `math: false` to disable both KaTeX and Typst math parsing, or leave the default `math: katex`.

### Inline & Block Math

```md
Inline: $bold(v) in RR^n$ and $norm(bold(v)) = sqrt(sum_(i=1)^n v_i^2)$

$$
nabla dot bold(E) = rho / epsilon_0
$$
```

All compilation happens at build time in Node.js with zero client-side JS runtime:

- **Typst >=0.15 (`@myriaddreamin/typst-ts-node-compiler >=0.8.0`)**: renders native [MathML](https://developer.mozilla.org/en-US/docs/Web/MathML) automatically, supporting text selection, screen readers, and `$$ {1|2|all}` click line highlighting.
- **Typst <0.15 (`@myriaddreamin/typst-ts-node-compiler 0.7.x`)**: automatically falls back to `#html.frame(...)` inline SVG with `currentColor` inheritance so equations adapt to light and dark mode seamlessly.

### Line Highlighting (MathML)

With Typst >=0.15 MathML output, line highlighting works the same way as KaTeX — add line ranges inside `{}` after `$$`, where each `\` starts a new line:

```md
$$ {1|2|3|all}
nabla dot bold(E)   &= rho / epsilon_0 \
nabla dot bold(B)   &= 0 \
nabla times bold(E) &= - (partial bold(B)) / (partial t)
$$
```

### Math Font (`fonts.math`)

When using browser-native MathML, configure `fonts.math` in headmatter to set the `font-family` applied to `.slidev-layout math`:

```yaml
---
math: typst
fonts:
  math: STIX Two Math
---
```

`fonts.math` is intentionally excluded from Google Fonts / coolLabs webfont requests because subsetted web fonts break MathML layout; prefer a locally installed or self-hosted OpenType Math font (such as `STIX Two Math`, `New Computer Modern Math`, or `Libertinus Math`).

## Fenced ` ```typst ` Code Blocks

Fenced ` ```typst ` blocks render diagrams, plots, and arbitrary Typst markup directly in your slides — and can coexist with fenced ` ```katex ` blocks in the same deck under any `math` setting (`'katex'`, `'typst'`, or `false`), while `math` controls the default `$...$` / `$$...$$` syntax:

````md
```typst
#import "@preview/fletcher:0.5.7" as fletcher: diagram, edge

#html.frame(diagram($
  G edge(f, ->) edge("d", pi, ->>) & im(f) \
  G slash ker(f) edge("ur", tilde(f), "hook-->")
$))
```
````

To disable automatic ` ```typst ` rendering (for example, to display syntax-highlighted Typst source code instead), set `typst: false` in headmatter:

```yaml
---
typst: false
---
```

### Theme-Aware CSS Variables (`var(...)`)

Inside ` ```typst ` blocks, you can reference CSS custom properties with `var(name)` or `var(--name)` — Slidev preserves them as `"var(--name)"` in the compiled SVG so diagrams respond to light/dark themes and theme variables:

````md
```typst
#html.frame(rect(
  fill: var(slidev-theme-primary),
  width: 60pt,
  height: 24pt,
))
```
````

## Configuration & `setup/typst.ts`

Pass `prelude` (prepended to every Typst compilation) and `inputs` (exposed via `sys.inputs`) in headmatter:

```yaml
---
math: typst
typst:
  prelude: |
    #let RR = $bb(R)$
  inputs:
    theme: dark
---
```

For advanced options (such as `compilerArgs` passed to `NodeCompiler.create(...)` or forcing `mathFormat: 'mathml' | 'svg'`), create `./setup/typst.ts`:

```ts
import { defineTypstSetup } from '@slidev/types'

export default defineTypstSetup(() => {
  return {
    prelude: '#let vec2(x, y) = $mat(x; y)$',
    inputs: {
      env: 'slides',
    },
    // mathFormat: 'svg',
  }
})
```

## Credits

`@slidev/addon-typst` builds directly on community work by:

- **[@GZGavinZhao](https://github.com/GZGavinZhao)** — Typst MathML rendering, `TypstBlockWrapper` line highlighting, and `fonts.math` (PR [#2655](https://github.com/slidevjs/slidev/pull/2655))
- **[@shigma](https://github.com/shigma)** — ` ```typst ` codeblock rendering, `prelude`/`inputs`, and `var(...)` CSS variable bridge ([`shigma/slidev-addon-typst`](https://github.com/shigma/slidev-addon-typst))
