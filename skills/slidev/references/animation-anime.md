---
name: anime
description: Declarative v-anime directive and Slidev-aware composables powered by Anime.js v4
---

# Anime.js Animations (`@slidev/addon-anime`)

Recommended animation addon for Slidev, powered by Anime.js v4 (replaces legacy `@slidev/addon-vueuse-motion`).

## Installation

Optional peer dependency of `@slidev/cli` (pre-installed in `starter` and `full-demo` templates):

```bash
pnpm add -D @slidev/addon-anime
```

Auto-activates on `v-anime` or `@slidev/addon-anime` imports; Slidev prompts to install if missing.

## `v-anime` Directive

Shorthand enter animation:

```html
<div v-anime="{ x: [-80, 0], opacity: [0, 1], duration: 500, ease: 'outQuad' }">
  Slidev
</div>
```

Click-synchronized states (`:initial`, `:enter`, `:leave`, `:click-N`, `:click-N-M`):

```html
<div
  v-anime
  :initial="{ x: -80, opacity: 0 }"
  :enter="{ x: 0, opacity: 1, duration: 600, ease: 'outBack' }"
  :click-1="{ y: 30, scale: 1.1 }"
  :click-2-4="{ x: 40, rotate: 6 }"
  :leave="{ x: 80, opacity: 0 }"
>
  Slidev
</div>
```

Combine with `v-click` on the same element; `:click-N` / `:click-N-M` automatically register with the slide's click counter.

## Composables (`useAnime` & `useAnimeTimeline`)

```vue
<script setup lang="ts">
import { spring, useAnime, useAnimeTimeline } from '@slidev/addon-anime'
import { useTemplateRef } from 'vue'

const el = useTemplateRef('el')
const step = useTemplateRef('step')

useAnime(el, {
  x: [-80, 0],
  opacity: [0, 1],
  ease: spring({ bounce: 0.4 }),
})

useAnimeTimeline((tl) => {
  if (!step.value)
    return
  tl.add(step.value, { x: 90, duration: 300 }).label('step1')
}, {
  clicks: { 1: 'step1' },
})
</script>
```

## Notes

- Prefer `@slidev/addon-anime` (`v-anime`) over `@slidev/addon-vueuse-motion` (`v-motion`), which is soft-deprecated.
- Print/export mode settles animations to their final state cleanly.
