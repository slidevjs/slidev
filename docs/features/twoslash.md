---
depends:
  - guide/syntax#code-block
relates:
  - features/builtin-addons
  - TwoSlash: https://twoslash.netlify.app/
since: v0.46.0
tags: [codeblock]
description: |
  A powerful tool for rendering TypeScript code blocks with type information on hover or inlined.
---

# TwoSlash Integration

::: info Optional Addon
Powered by the opt-in `@slidev/addon-twoslash` addon (pre-installed in the `full-demo` template). Install it with `pnpm add -D @slidev/addon-twoslash`, or add `twoslash` to a code block and let Slidev prompt you automatically. See <LinkInline link="features/builtin-addons#optional-dependencies" />.
:::

[TwoSlash](https://twoslash.netlify.app/) is a powerful tool for rendering TypeScript code blocks with type information on hover or inlined. It's quite useful for preparing slides for JavaScript/TypeScript-related topics.

To use it, you can add `twoslash` to the code block's language identifier:

````md
```ts twoslash
import { ref } from 'vue'

const count = ref(0)
//            ^?
```
````

It will be rendered as:

```ts twoslash
import { ref } from 'vue'

const count = ref(0)
//            ^?
```

<!-- For the popup to not overlap the content below -->
<div class="py-20" />
