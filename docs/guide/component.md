---
outline: deep
---

# Components in Slides

One of the most powerful features of Slidev is the ability to use Vue components directly in your slides. This allows you to create interactive and dynamic content with ease.

## Using Components {#use}

With the help of [`unplugin-vue-components`](https://github.com/unplugin/unplugin-vue-components), Slidev allows you to use Vue components directly in your slides without importing them manually:

```md
# My Slide

<MyComponent :count="4"/>
```

The components come from:

- Built-in components. See [Built-in Components](../builtin/components) for reference.
- Provided by the theme and addons. See <LinkInline link="guide/theme-addon" />.
- Custom components in the `components` directory. See the next section.
- npm packages, after you install and import them. See [Importing from npm Packages](#npm).

## Writing Components {#write}

To create a custom component, simply create a new Vue file in the `components` directory:

```bash
your-slidev/
  ├── ...
  ├── slides.md
  └── components/
      ├── ...
      └── MyComponent.vue
```

Refer to the [Vue documentation](https://vuejs.org/guide/essentials/component-basics.html) for how to write Vue components.

You can also <LinkInline link="guide/write-addon" /> to reuse and share your components with others.

## Importing from npm Packages {#npm}

Vue 3 components published on npm are not auto-imported. Install the package in the project containing `slides.md`, then import or register it with one of the patterns below (`example-vue-component` and `ExampleChart` are placeholders).

### Install {#npm-install}

Run the install from the project that contains `slides.md`, then restart the dev server so Vite picks up the new dependency:

::: code-group

```bash [pnpm]
pnpm add example-vue-component
```

```bash [npm]
npm install example-vue-component
```

```bash [yarn]
yarn add example-vue-component
```

```bash [bun]
bun add example-vue-component
```

:::

### Import on one slide {#npm-slide}

Each slide is compiled as its own Vue single-file component. Import a component in the slide's `<script setup>` block (default or named export) and use the binding as the tag—it applies to that slide only:

```md
# Chart

<ExampleChart :value="42" />

<script setup lang="ts">
import ExampleChart from 'example-vue-component'
// or: import { ExampleChart } from 'example-vue-charts'
</script>
```

A slide can only have one `<script setup>` block, so add the import to your existing block if you already have one. The same `import` works in any local `.vue` file, including `components/` and `layouts/`.

### Reuse across slides via `components/` {#npm-reuse}

Put a file in `components/` to auto-import the component across all slides, layouts, and other components. The file name becomes the PascalCase tag (`components/ExampleChart.ts` or `components/example-chart.ts` -> `<ExampleChart />`).

To expose a library component unchanged (preserving its props, events, and slots), re-export it as default from a `.ts` file:

```ts
// components/ExampleChart.ts
export { default } from 'example-vue-component'
// or for a named export:
// export { ExampleChart as default } from 'example-vue-charts'
```

To add default props or extra markup, wrap it in a `.vue` file:

```vue
<!-- components/RevenueChart.vue -->
<script setup lang="ts">
import ExampleChart from 'example-vue-component'
</script>

<template>
  <ExampleChart :value="42" />
</template>
```

Avoid reusing a built-in, theme, or addon component name—those take precedence and Slidev ignores conflicting files in `components/`.

### Register on the Vue app {#npm-global}

Use `setup/main.ts` to install a Vue plugin (`app.use`) or register a component globally (`app.component`), making it available in slides, layouts, and global layers without adding files under `components/`:

```ts
// setup/main.ts
import { defineAppSetup } from '@slidev/types'
import ExamplePlugin, { ExampleChart } from 'example-vue-component'

export default defineAppSetup(({ app }) => {
  app.use(ExamplePlugin)
  app.component('ExampleChart', ExampleChart)
})
```

See [Configure Vue App](../custom/config-vue) and <LinkInline link="features/global-layers" />.

Built-in, theme, addon, and `components/` files are imported directly into slides, so they take precedence over `app.component` when names collide.

### Styles {#npm-styles}

If the package ships a stylesheet, import it next to the component (in a slide `<script setup>` or a `components/*.ts` re-export):

```ts
// components/ExampleChart.ts
import 'example-vue-component/style.css'

export { default } from 'example-vue-component'
```

Or load it once for the entire deck in [`styles/index.ts`](../custom/directory-structure#style) (or `setup/main.ts`):

```ts
// styles/index.ts
import 'example-vue-component/style.css'
```

### Resolvers {#npm-resolvers}

Some libraries publish an [`unplugin-vue-components`](https://github.com/unplugin/unplugin-vue-components) resolver so tags are imported on demand. Slidev forwards [`slidev.components`](../custom/config-vite#configure-internal-plugins) in `vite.config.ts` to that plugin.

Values you set there replace Slidev's defaults for the same field:

- A custom `resolvers` list replaces the built-in icon resolver, so icon components such as `<carbon-logo-github />` stop resolving. See <LinkInline link="features/icons" />.
- A custom `dirs` list replaces the scan of built-in, theme, addon, and `components/` directories.

Prefer a slide import, a file in `components/`, or `app.component` for most decks. Use a resolver only when the library requires one and you are ready to supply the full `resolvers` list yourself.
