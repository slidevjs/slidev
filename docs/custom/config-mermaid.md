# Configure Mermaid

<Environment type="client" />

Create `./setup/mermaid.ts` with the following content:

```ts twoslash [setup/mermaid.ts]
import { defineMermaidSetup } from '@slidev/types'

export default defineMermaidSetup(() => {
  return {
    theme: 'forest',
  }
})
```

The return value should be the custom configs for [Mermaid](https://mermaid.js.org/). Refer to the [Mermaid documentation](https://mermaid.js.org/config/schema-docs/config.html) or the type definition for the full config list.

Theme precedence is resolved in this order:

1. Explicit per-diagram `theme` option (e.g. `{theme: 'neutral'}`)
2. Explicit `theme` configured in `./setup/mermaid.ts`
3. Automatic Slidev color-mode fallback (`'dark'` in dark mode, `'default'` in light mode)

Omit `theme` in `./setup/mermaid.ts` if you want Slidev to switch between Mermaid's light and dark themes automatically.

## Icons {#icons}

The setup function receives the `mermaid` instance used to render the diagrams. Use it to register [icon packs](https://mermaid.js.org/config/icons.html), for example from an [Iconify](https://icon-sets.iconify.design/) collection installed as `@iconify-json/*`:

```ts [setup/mermaid.ts]
import { defineMermaidSetup } from '@slidev/types'

export default defineMermaidSetup((mermaid) => {
  mermaid.registerIconPacks([
    {
      name: 'carbon',
      loader: () => import('@iconify-json/carbon').then(m => m.icons),
    },
  ])
})
```

The icons are then available as `name:icon` in the diagrams that support them, such as flowcharts and architecture diagrams:

````md
```mermaid
flowchart LR
  A@{ icon: "carbon:checkmark-filled", label: "Feature 1" } --> B@{ icon: "carbon:in-progress", label: "Feature 2" }
```
````

::: tip
Do not import `mermaid` in the setup file to register the icons. Slidev bundles its own copy, and icons registered on another one are not found.
:::

## Custom theme/styles

In case you want to create your custom Mermaid themes or styles, you can do this by defining `themeVariables` like in the following example:

```ts twoslash
import { defineMermaidSetup } from '@slidev/types'

export default defineMermaidSetup(() => {
  return {
    theme: 'base',
    themeVariables: {
      // General theme variables
      noteBkgColor: '#181d29',
      noteTextColor: '#F3EFF5cc',
      noteBorderColor: '#404551',

      // Sequence diagram variables
      actorBkg: '#0E131F',
      actorBorder: '#44FFD2',
      actorTextColor: '#F3EFF5',
      actorLineColor: '#F3EFF5',
      signalColor: '#F3EFF5',
      signalTextColor: '#F3EFF5',
    }
  }
})
```

You can find all theme variables on the [Mermaid Theme Configuration](https://mermaid.js.org/config/theming.html) page.
