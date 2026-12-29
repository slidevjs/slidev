---
name: twoslash
description: Show TypeScript type information inline or on hover in code blocks
---

# TwoSlash Integration

Show TypeScript type information inline or on hover. Powered by the optional `@slidev/addon-twoslash` addon (`pnpm add -D @slidev/addon-twoslash`, or let Slidev prompt on first use).

## Usage

````md
```ts twoslash
import { ref } from 'vue'

const count = ref(0)
//            ^?
```
````

## Features

- Type information on hover
- Inline type annotations with `^?`
- Errors and warnings display
- Full TypeScript compiler integration

## Annotations

```ts twoslash
const count = ref(0)
//            ^?
// Shows: const count: Ref<number>
```

## Use Case

Perfect for TypeScript/JavaScript teaching materials where showing types helps understanding.

## Resources

- TwoSlash docs: https://twoslash.netlify.app/
