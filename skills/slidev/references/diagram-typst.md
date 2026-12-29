---
name: typst
description: Opt-in Typst math and fenced typst diagram rendering powered by @slidev/addon-typst
---

# Typst (`@slidev/addon-typst`)

Build-time Typst math (`math: typst`) and fenced ` ```typst ` diagram/block rendering with zero client-side JS runtime.

## Installation

Optional peer dependency of `@slidev/cli` (pre-installed in `full-demo` template; ~50 MiB native compiler binary):

```bash
pnpm add -D @slidev/addon-typst
```

Auto-activates on `math: typst`, ` ```typst ` fences, `<TypstBlockWrapper>`, `typst` headmatter, or `setup/typst.*`.

## Typst Math (`math: typst`)

Switch `$...$` and `$$...$$` from KaTeX to Typst in headmatter:

```yaml
---
math: typst
fonts:
  math: STIX Two Math
---
```

```md
Inline: $bold(v) in RR^n$

$$ {1|2|all}
nabla dot bold(E)   &= rho / epsilon_0 \
nabla dot bold(B)   &= 0
$$
```

- Uses native MathML on Typst >= 0.15 (with click line highlighting) and inline SVG with `currentColor` inheritance on Typst < 0.15.

## Fenced `typst` Blocks & Coexistence with KaTeX

Fenced ` ```typst ` blocks work under any `math:` setting (`katex`, `typst`, or `false`), so ` ```typst ` and ` ```katex ` blocks can coexist on the same slide:

````md
```typst
#set text(size: 14pt)
$ integral_(-infinity)^infinity e^(-x^2) dif x = sqrt(pi) $
```
````

## Opt-Out

Set `typst: false` to disable fenced blocks or `math: katex` / `math: false` for inline/block math.
