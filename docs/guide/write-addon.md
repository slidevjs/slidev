# Writing Addons

> Please read <LinkInline link="guide/theme-addon" /> and <LinkInline link="guide/write-theme" /> first.

Each slides project can only have one theme, but can have multiple addons.

## Capability

Theoretically, all the capabilities of a theme can be done in an addon. However, an addon is more like a plugin that extends the functionalities of Slidev.

It's recommended to implement one or more of the following points in an addon:

- Provide custom components
- Provide _new_ layouts
- Provide new code snippets
- Provide new code runners
- Configure tools like UnoCSS, Vite, etc.

However, the following points are **not** recommended to be done in an addon, and may be better [implemented as a theme](./write-theme):

- Wildcard global styles
- Overriding existing layouts
- Overriding configurations
- Other things that may be incompatible with the theme and other addons

An addon can also specify its required Slidev version in the same way as themes.

## Extension Hooks {#extension-hooks}

In addition to `components/`, `layouts/`, `styles/`, and `index.html`, addons can hook into Slidev's build, markdown, client, and export pipelines through files under `setup/`. Both TypeScript and pre-compiled ESM setup files (`setup/*.{ts,js,mts,mjs}`) are supported.

### Markdown & Shiki Transformers (`setup/transformers.*`)

Use `defineTransformersSetup` to register `pre`, `codeblocks`, `markdown` (markdown-it plugins for `'slide'` and `'note'` targets), and `shiki` (dynamic per-codeblock Shiki transformers). Codeblock transformers also receive `ctx.snippet` when expanded from `<<<` snippet imports. See [Configure Transformers](/custom/config-transformers).

### Vite Plugins & `options.utils` (`setup/vite-plugins.*`)

`defineVitePluginsSetup((options) => [...])` receives `ResolvedSlidevOptions`, including `options.utils` helpers designed for addons:

- `vueCustomElements` (`Set<string>`) — register custom element tag names (such as MathML tags for KaTeX) so Vue does not treat them as unresolved components.
- `shikiBundledLangs` — register functions returning extra Shiki language IDs to include in `/@slidev/shiki-bundled` for browser-side highlighting.
- `hmrVirtualModules` (`Set<string>`) — virtual module IDs to preserve during slide Markdown HMR reloads.
- `createAddonDepsConfig({ root, packageName, include, exclude })` — build Vite `optimizeDeps` and global-install `resolve.alias` config for the addon's own dependencies.
- `loadSetups(name, args)` — load Node-side `setup/<name>.{ts,js,mts,mjs}` files across themes, addons, and the user's project.
- `importOptionalDependency(name)` & `requestOptionalDependency(pkgName, purpose)` — resolve optional peer dependencies and trigger Slidev's interactive installer (in-app browser dialog in `dev` mode, CLI prompt in `build`/`export`).

### Dynamic Client Setups (`/@slidev/setups/<name>`)

Client-side addon code can import `/@slidev/setups/<name>` for any custom `<name>` to collect default exports from `setup/<name>.{ts,js,mts,mjs}` across all active roots (themes, addons, project root, and user root).

### Export Lifecycle Attributes

When rendering asynchronous content or offscreen measurement containers in the browser, addons can coordinate with `@slidev/export` using two DOM attributes:

- `data-slidev-export-pending` — while any element on the page has this attribute, `@slidev/export` waits before capturing the slide. Remove it once async rendering completes.
- `data-slidev-export-hide` — elements with this attribute (such as hidden SVG measurement containers injected via `index.html`) are automatically hidden during export capture.

## Previewing

The same as themes, you can preview your addon via a `./slides.md` like this:

```md [slides.md]
---
addons:
  - ./
---
```

## Publishing

When publishing the addon, non-JS files like `.vue` and `.ts` files can be published directly without compiling. Slidev will automatically compile them when using the addon.

Addons should follow the following conventions:

- Package name should start with `slidev-addon-`. For example, `slidev-addon-name` or `@scope/slidev-addon-name`
- Add `"slidev-addon"` and `"slidev"` in the `keywords` field of your `package.json`

Addons can be used locally without publishing to NPM. If your addon is only for personal use, you can simply use it as a local addon, or publish it as a private scoped package. However, it is recommended to publish it to the NPM registry if you want to share it with others.
