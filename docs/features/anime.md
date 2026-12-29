---
relates:
  - guide/animations#anime
  - features/builtin-addons
  - Anime.js: https://animejs.com/
tags: [animation, addon]
description: |
  Declarative `v-anime` directive and Slidev-aware composables powered by Anime.js v4.
---

# Anime.js Integration

Slidev provides an opt-in official animation addon, `@slidev/addon-anime`, powered by [Anime.js v4](https://animejs.com/). It is the **recommended animation addon** for new Slidev presentations (replacing legacy `@slidev/addon-vueuse-motion`) and is pre-installed in both the `starter` and `full-demo` templates.

`@slidev/addon-anime` is an **optional peer dependency** of `@slidev/cli`, so minimal `@slidev/cli` projects that do not use it never download `animejs`. Whenever a slide uses the `v-anime` directive or imports from `@slidev/addon-anime`, Slidev automatically activates it — or prompts to install it if it is not installed yet.

## Installation

Install `@slidev/addon-anime` in your project:

```bash
pnpm add -D @slidev/addon-anime
```

If you use `v-anime` or import from `@slidev/addon-anime` before installing the package:

- **In `slidev` (dev mode)**: Slidev keeps the dev server running and displays an in-app install dialog in the browser to install `@slidev/addon-anime` and restart automatically.
- **In `slidev build` / `slidev export`**: Slidev prompts interactively in the terminal (or prints the exact install command in non-interactive CI environments).

See <LinkInline link="features/builtin-addons#optional-dependencies" /> for details.

## Declarative `v-anime` Directive

### Shorthand Enter Animation

Pass any Anime.js v4 parameters directly to `v-anime` for a concise enter animation:

```html
<div v-anime="{ x: [-80, 0], opacity: [0, 1], duration: 500, ease: 'outQuad' }">
  Slidev
</div>
```

### Variants & Click-Driven States

Use `:initial`, `:enter`, `:leave`, and `:click-N` / `:click-N-M` props to choreograph multi-step animations synchronized with Slidev's navigation and click counter:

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

You can also combine `v-click` with `v-anime` on the same element:

```html
<div
  v-click="[2, 4]"
  v-anime
  :initial="{ x: -50, opacity: 0 }"
  :enter="{ x: 0, opacity: 1, duration: 500 }"
  :leave="{ x: 50, opacity: 0 }"
>
  Shown at click 2 and hidden at click 4.
</div>
```

Any `:click-N` or `:click-N-M` props automatically register with the slide's click counter, so you do not need to set `clicks:` manually in frontmatter.

## Composables & Utilities

Import Slidev-aware composables and Anime.js v4 helpers directly from `@slidev/addon-anime`:

### `useAnime`

Runs an Anime.js animation that restarts on slide enter, resets (or reverses/pauses) on slide leave, jumps to the final frame in print/overview mode, and reverts on unmount:

```vue
<script setup lang="ts">
import { spring, useAnime } from '@slidev/addon-anime'
import { useTemplateRef } from 'vue'

const box = useTemplateRef('box')

useAnime(box, {
  x: [-120, 0],
  scale: [0.85, 1],
  opacity: [0, 1],
  ease: spring({ bounce: 0.4 }),
})
</script>

<template>
  <div ref="box" class="p-4 rounded bg-teal-500/20">
    Spring entrance
  </div>
</template>
```

### `useAnimeTimeline`

Creates an Anime.js v4 timeline (`createTimeline`) synced to slide enter/leave and optionally stepped by Slidev clicks via `tl.label(...)`:

```vue
<script setup lang="ts">
import { stagger, useAnimeTimeline } from '@slidev/addon-anime'

useAnimeTimeline((tl) => {
  tl.add('.card', {
    y: [30, 0],
    opacity: [0, 1],
    delay: stagger(80),
    duration: 450,
  })
    .label('step1')
    .add('.card', {
      scale: 1.08,
      duration: 350,
    })
    .label('step2')
}, {
  clicks: { 1: 'step1', 2: 'step2' },
})
</script>
```

### Re-exported Anime.js Utilities

`@slidev/addon-anime` re-exports core Anime.js v4 utilities so you can import everything from one place:

`animate`, `createTimeline`, `spring`, `createSpring`, `stagger`, `svg`, `splitText`, `utils`, and `eases`.

## Print, Export, and Overview Behavior

In print/PDF export mode (`?print` / `slidev export`) and non-active render contexts (such as the slide overview), `v-anime`, `useAnime`, and `useAnimeTimeline` jump immediately to the target final frame (`delay: 0`, instant seek) so exported PDFs and thumbnails always capture crisp completed states without half-finished transitions.
