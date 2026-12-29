---
relates:
  - features/builtin-addons
  - features/typst
  - Demo: /demo/full-demo/12
  - KaTeX: https://katex.org/
tags: [codeblock, syntax, addon]
description: |
  Opt-in LaTeX math rendering powered by KaTeX (`@slidev/addon-katex`).
---

# LaTeX

Slidev supports LaTeX math equations powered by [KaTeX](https://katex.org/) through the opt-in `@slidev/addon-katex` addon.

::: info Optional Addon
`@slidev/addon-katex` is an optional peer dependency of `@slidev/cli` (pre-installed in the `full-demo` template). Install it with `pnpm add -D @slidev/addon-katex`, or write `$...$` / `$$...$$` / ` ```katex ` in your slides and let Slidev prompt you automatically. See <LinkInline link="features/builtin-addons#optional-dependencies" />.
:::

::: tip
Prefer [Typst](https://typst.app/) syntax for math or diagrams? Set `math: typst` in your headmatter to use the opt-in `@slidev/addon-typst` addon — see <LinkInline link="features/typst" />. Both ` ```katex ` and ` ```typst ` fenced blocks can also coexist in the same deck.
:::

## Inline

Surround your LaTeX with a single `$` on each side for inline rendering.

```md
$\sqrt{3x-1}+(1+x)^2$
```

## Block

Use two (`$$`) for block rendering. This mode uses bigger symbols and centers
the result.

```latex
$$
\begin{aligned}
\nabla \cdot \vec{E} &= \frac{\rho}{\varepsilon_0} \\
\nabla \cdot \vec{B} &= 0 \\
\nabla \times \vec{E} &= -\frac{\partial\vec{B}}{\partial t} \\
\nabla \times \vec{B} &= \mu_0\vec{J} + \mu_0\varepsilon_0\frac{\partial\vec{E}}{\partial t}
\end{aligned}
$$
```

## Line Highlighting

To highlight specific lines, simply add line numbers within bracket `{}`. Line numbers start counting from 1 by default.

```latex
$$ {1|3|all}
\begin{aligned}
\nabla \cdot \vec{E} &= \frac{\rho}{\varepsilon_0} \\
\nabla \cdot \vec{B} &= 0 \\
\nabla \times \vec{E} &= -\frac{\partial\vec{B}}{\partial t} \\
\nabla \times \vec{B} &= \mu_0\vec{J} + \mu_0\varepsilon_0\frac{\partial\vec{E}}{\partial t}
\end{aligned}
$$
```

The `at` and `finally` options of [code blocks](#line-highlighting) are also available for LaTeX blocks.

## Fenced `katex` Code Blocks

You can also render KaTeX display math with a fenced `katex` code block (with optional line-highlighting ranges), which works even when `math: typst` or `math: false` is set in headmatter so `katex` and `typst` blocks can coexist in the same deck:

````md
```katex {1|2|all}
\begin{aligned}
a &= 1 \\
b &= 2
\end{aligned}
```
````

## Chemical equations

To enable the rendering of chemical equations, the [mhchem](https://github.com/KaTeX/KaTeX/tree/main/contrib/mhchem)
KaTeX extension needs to be loaded.

Create `vite.config.ts` with the following content:

```ts
import 'katex/contrib/mhchem'

export default {}
```

Now chemical equations can be rendered properly.

```latex
$$
\displaystyle{\ce{B(OH)3 + H2O <--> B(OH)4^- + H+}}
$$
```

Learn more: [Syntax](https://mhchem.github.io/MathJax-mhchem)

---

<TheTweet id="1392246507793915904" />
