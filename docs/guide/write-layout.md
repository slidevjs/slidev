# Writing Layouts

> Please read <LinkInline link="guide/layout" /> first.

To create a custom layout, simply create a new Vue file in the `layouts` directory:

```bash
your-slidev/
  ├── ...
  ├── slides.md
  └── layouts/
      ├── ...
      └── MyLayout.vue
```

Layouts are Vue components, so you can use all the features of Vue in them.

In the layout component, use `<slot/>` (the default slot) for the slide content:

```vue [default.vue]
<template>
  <div class="slidev-layout default">
    <slot />
  </div>
</template>
```

You can also have [named slots](https://vuejs.org/guide/components/slots.html) for more complex layouts:

```vue [split.vue]
<template>
  <div class="slidev-layout split">
    <div class="left">
      <slot name="left" />
    </div>
    <div class="right">
      <slot name="right" />
    </div>
  </div>
</template>
```

And then use it with <LinkInline link="features/slot-sugar" />.

## Resolving Frontmatter Asset URLs {#resolving-asset-urls}

When your layout accepts an asset path from frontmatter (such as `image` or `logo`), users may pass a root-relative path like `/logo.png` that needs to respect the `--base` option during builds.

Import `resolveAssetUrl` from `@slidev/client` to resolve those paths against `import.meta.env.BASE_URL`:

```vue [brand.vue]
<script setup lang="ts">
import { resolveAssetUrl } from '@slidev/client'
import { computed } from 'vue'

const props = defineProps<{
  logo?: string
}>()

const logoSrc = computed(() => props.logo ? resolveAssetUrl(props.logo) : undefined)
</script>

<template>
  <div class="slidev-layout brand">
    <img v-if="logoSrc" :src="logoSrc" class="h-8">
    <slot />
  </div>
</template>
```

`resolveAssetUrl` prefixes root-relative paths with `import.meta.env.BASE_URL`, leaves external URLs untouched, and avoids double-prefixing paths that were already expanded with the `${BASE_URL}` placeholder in frontmatter. For background images, `@slidev/client` also exports `handleBackground`, which uses `resolveAssetUrl` internally.
