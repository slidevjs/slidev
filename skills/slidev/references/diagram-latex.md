---
name: latex
description: Render mathematical equations using KaTeX
---

# LaTeX

Render mathematical equations via the optional `@slidev/addon-katex` addon (`pnpm add -D @slidev/addon-katex`, or let Slidev prompt on first use). For Typst syntax or side-by-side coexistence, see [diagram-typst](diagram-typst.md).

## Fenced `katex` Block

Works even when `math: typst` or `math: false` is configured:

````md
```katex {1|2|all}
\begin{aligned}
a &= 1 \\
b &= 2
\end{aligned}
```
````

## Inline Math

```md
$\sqrt{3x-1}+(1+x)^2$
```

## Block Math

```md
$$
\begin{aligned}
\nabla \cdot \vec{E} &= \frac{\rho}{\varepsilon_0} \\
\nabla \cdot \vec{B} &= 0
\end{aligned}
$$
```

## Line Highlighting

```md
$$ {1|3|all}
\begin{aligned}
\nabla \cdot \vec{E} &= \frac{\rho}{\varepsilon_0} \\
\nabla \cdot \vec{B} &= 0 \\
\nabla \times \vec{E} &= -\frac{\partial\vec{B}}{\partial t}
\end{aligned}
$$
```

## Chemical Equations

Enable mhchem extension in `vite.config.ts`:

```ts
import 'katex/contrib/mhchem'

export default {}
```

Then use:

```md
$$
\ce{B(OH)3 + H2O <--> B(OH)4^- + H+}
$$
```
