---
name: animations
description: Click animations, motion effects, and slide transitions
---

# Animations

Click animations, motion effects, and slide transitions.

## Click Animations

### v-click Directive

```md
<div v-click>Appears on click</div>
<div v-click>Appears on next click</div>
```

### v-clicks Component

Animate list items:

```md
<v-clicks>

- Item 1
- Item 2
- Item 3

</v-clicks>
```

With depth for a nested list that is the only child:

```md
<v-clicks depth="2">

- Parent 1
  - Child 1
  - Child 2
- Parent 2

</v-clicks>
```

`lists` and `tables` do the same when lists and tables sit next to paragraphs or each other. The number is the depth. `lists="1"` reveals top-level items, `lists="2"` also reveals nested items, `tables="1"` reveals body rows, and `tables="2"` reveals body cells.

```md
<v-clicks lists="2" tables="1">

Intro paragraph.

- Item 1
  - Nested item
- Item 2

| Name | Priority |
| ---- | -------- |
| Alpha | High |

</v-clicks>
```

### Click Positioning

Relative positioning:
```md
<div v-click>1st (default)</div>
<div v-click="+1">2nd</div>
<div v-click="-1">Same as previous</div>
```

Absolute positioning:
```md
<div v-click="3">Appears on click 3</div>
<div v-click="[2,5]">Visible clicks 2-5</div>
```

### v-after

Show with previous element:

```md
<div v-click>Main element</div>
<div v-after>Appears with main element</div>
```

### v-switch

Conditional rendering by click (use `#N-` for an open-ended range that stays visible through later clicks):

```md
<v-switch>
  <template #1>First state</template>
  <template #2>Second state</template>
  <template #3->Stays visible until slide advances</template>
</v-switch>
```

### Collapse Hidden Elements (`v-click.display-none`)

Collapse hidden elements with `display: none` while keeping them mounted in the DOM (preserving state and animation presets):

```md
<p v-click.display-none>Inserted on click</p>
<v-click display-none>Inserted on click</v-click>
<v-clicks display-none>

- Item 1
- Item 2

</v-clicks>
```

## Custom Click Count

```md
---
clicks: 10
---
```

Or starting from specific count:

```md
---
clicksStart: 5
---
```

## Anime.js Animations (`v-anime` — Recommended)

Powered by optional `@slidev/addon-anime` (pre-installed in `starter` and `full-demo`). See [animation-anime](animation-anime.md) for `useAnime` and `useAnimeTimeline`:

```md
<div
  v-anime
  :initial="{ x: -80, opacity: 0 }"
  :enter="{ x: 0, opacity: 1, duration: 600, ease: 'outBack' }"
  :click-1="{ scale: 1.2 }"
  :leave="{ x: 80, opacity: 0 }"
>
  Animated content
</div>
```

## Legacy Motion Animations (`v-motion` — Soft-Deprecated)

Powered by optional compatibility addon `@slidev/addon-vueuse-motion` (`pnpm add -D @slidev/addon-vueuse-motion`). Because `@vueuse/motion` is no longer actively maintained, prefer `v-anime` (`@slidev/addon-anime`) for new decks:

```md
<div
  v-motion
  :initial="{ x: -100, opacity: 0 }"
  :enter="{ x: 0, opacity: 1 }"
>
  Animated content
</div>
```

Click-based motion:

```md
<div
  v-motion
  :initial="{ scale: 1 }"
  :click-1="{ scale: 1.5 }"
  :click-2="{ scale: 1 }"
>
  Scales on clicks
</div>
```

## Slide Transitions

In headmatter (all slides):

```md
---
transition: slide-left
---
```

Per-slide:

```md
---
transition: fade
---
```

### Built-in Transitions

- `fade` / `fade-out`
- `slide-left` / `slide-right`
- `slide-up` / `slide-down`
- `view-transition` (View Transitions API)

### Directional Transitions

Different transitions for forward/backward:

```md
---
transition: slide-left | slide-right
---
```

### Transitions in a 2D Grid

With nested slides (`nested: true`), the `slide-*` transitions follow the axis of the movement: sliding horizontally between columns and vertically between nested slides. Other transitions are unchanged.

### Custom Transitions

Define CSS classes:

```css
.my-transition-enter-active,
.my-transition-leave-active {
  transition: all 0.5s ease;
}
.my-transition-enter-from,
.my-transition-leave-to {
  opacity: 0;
  transform: translateX(100px);
}
```

Use: `transition: my-transition`

## CSS Classes & Attributes

Animation targets get these classes:
- `.slidev-vclick-target` - Animated element
- `.slidev-vclick-hidden` - Hidden state
- `.slidev-vclick-current` - Current click target
- `.slidev-vclick-prior` - Previously shown

Each slide wrapper (`.slidev-page`) exposes the current click count via `data-slidev-clicks`, which can be targeted in CSS:

```css
.slidev-page[data-slidev-clicks='2'] .highlight {
  opacity: 1;
  transform: scale(1.1);
}
```

## Default Animation CSS

```css
.slidev-vclick-target {
  transition: opacity 100ms ease;
}
.slidev-vclick-hidden {
  opacity: 0;
  pointer-events: none;
}
```
