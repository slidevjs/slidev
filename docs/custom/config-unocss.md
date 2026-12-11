# Configure UnoCSS

<Environment type="node" />

[UnoCSS](https://unocss.dev) is now the default CSS framework for Slidev since v0.42.0. UnoCSS is a fast atomic CSS engine that has full flexibility and extensibility. Most of the Tailwind CSS classes are supported **out-of-box**, and you can also extend it with your own configurations.

By default, Slidev enables the following presets out-of-box:

- [@unocss/preset-wind3](https://unocss.dev/presets/wind3) - Tailwind / Windi CSS compatible utilities
- [@unocss/preset-attributify](https://unocss.dev/presets/attributify) - Attributify mode
- [@unocss/preset-icons](https://unocss.dev/presets/icons) - Use any icons as class
- [@unocss/preset-web-fonts](https://unocss.dev/presets/web-fonts) - Use web fonts at ease
- [@unocss/transformer-directives](https://unocss.dev/transformers/directives) - Use `@apply` in CSS

Slidev also adds shortcuts as can be seen in its [source code](https://github.com/slidevjs/slidev/blob/main/packages/client/uno.config.ts).

You can therefore style your content the way you want. For example:

```html
<div class="grid pt-4 gap-4 grid-cols-[100px,1fr]">

### Name

- Item 1
- Item 2

</div>
```

## Configurations

You can create `uno.config.ts` under the root of your project to extend the builtin configurations

```ts twoslash [uno.config.ts]
import { defineConfig } from 'unocss'

export default defineConfig({
  shortcuts: {
    // custom the default background
    'bg-main': 'bg-white text-[#181818] dark:(bg-[#121212] text-[#ddd])',
  },
  // ...
})
```

### Custom Icon Collections

Slidev pre-configures `@unocss/preset-icons` with the built-in `slidev` collection (e.g. `i-slidev-logo`) and icon package resolution across your project, theme, and addon roots. You can add custom collections or options by including `presetIcons` in `uno.config.ts` (or `unocss.config.ts` / `setup/unocss.ts`), and Slidev will merge them with the built-in configuration:

```ts [uno.config.ts]
import { defineConfig, presetIcons } from 'unocss'

export default defineConfig({
  presets: [
    presetIcons({
      collections: {
        custom: {
          circle: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" fill="currentColor"/></svg>',
        },
      },
    }),
  ],
})
```

When multiple configurations (theme, addons, user) define `presetIcons`, distinct collections coexist. Inline icon maps for the same collection name are merged by icon key (later entries override earlier ones), while loader-based collections with duplicate names override earlier ones in `theme → addon → user` order with a warning.

Learn more about [UnoCSS configurations](https://unocss.dev/guide/config-file)
