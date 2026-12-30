# Directory Structure

Slidev employs some directory structure conventions to minimize the configuration surface and to make the functionality extensions flexible and intuitive.

The conventional directory structure is:

```bash
your-slidev/
  ├── components/       # custom components
  ├── layouts/          # custom layouts
  ├── public/           # static assets
  ├── setup/            # custom setup / hooks
  ├── snippets/         # code snippets
  ├── styles/           # custom style
  ├── index.html        # injections to index.html
  ├── slides.md         # the main slides entry
  └── vite.config.ts    # extending vite config
```

All of them are optional.

These paths are resolved relative to the directory holding your slides entry, so if you run `slidev slides/deck.md` they are looked up inside `slides/`. The `setup/` directory is the exception: it is also read from your project root (the closest directory with a `package.json`), so shared hooks keep working when the entry lives in a subdirectory. A `setup/` file next to the entry takes precedence over one in the project root.

## Components

Pattern: `./components/*.{vue,js,ts,jsx,tsx,md}`

<LinkCard link="guide/component" />

A `.vue` file here can wrap a component imported from an npm package, and a `.ts` file can re-export one so it is auto-imported in slides. See [Importing from npm Packages](../guide/component#npm).

## Layouts

Pattern: `./layouts/**/*.{vue,js,mjs,ts,mts}`

<LinkCard link="guide/layout" />

### Sharing layouts and components across decks

If you keep each deck in its own directory, put the layouts and components they share in a [local theme](../guide/theme-addon#use-theme):

```text
talks/
  ├── shared-theme/
  │   ├── components/TeamLogo.vue
  │   └── layouts/team-cover.vue
  ├── intro/slides.md
  └── workshop/slides.md
```

Start both `slides.md` files with the following to use the shared layout and logo on the first slide:

```md
---
theme: ../shared-theme
layout: team-cover
---

<TeamLogo />

# Welcome
```

Slidev resolves `../shared-theme` relative to each `slides.md` file, even when you run `slidev intro/slides.md` or `slidev workshop/slides.md` from `talks/`.

## Public

Pattern: `./public/*`

Assets in this directory will be served at root path `/` during dev, and copied to the root of the dist directory as-is. When referencing `public/` files inside frontmatter or headmatter under a custom `--base` path, prefix them with `${BASE_URL}` (see [Base Path](../guide/hosting#base)). Read more about [Assets Handling](../guide/faq#assets-handling).

## Style

Pattern: `./style.css` | `./styles/index.{css,js,ts}`

Files following this convention will be injected to the App root. If you need to import multiple CSS entries, you can create the following structure and manage the import order yourself.

:::warning
Global CSS here also applies to the presenter UI. Prefer scoping styles to individual slides, or wrap your selectors under `.slidev-layout` to avoid leaking styles into presenter mode.

**Example:** Use `.slidev-layout .grid { ... }` instead of just `.grid { ... }`.
:::

```bash
your-slidev/
  ├── ...
  └── styles/
      ├── index.ts
      ├── base.css
      ├── code.css
      └── layouts.css
```

```ts
// styles/index.ts

import './base.css'
import './code.css'
import './layouts.css'
```

Styles will be processed by [UnoCSS](https://unocss.dev/) and [PostCSS](https://postcss.org/), so you can use CSS nesting and [at-directives](https://unocss.dev/transformers/directives#apply) and Nested CSS out-of-box. For example:

<!-- eslint-skip -->

```css
.slidev-layout {
  --uno: px-14 py-10 text-[1.1rem];

  h1, h2, h3, h4, p, div {
    --uno: select-none;
  }

  pre, code {
    --uno: select-text;
  }

  a {
    color: theme('colors.primary');
  }
}
```

Learn more about the syntax [here](https://unocss.dev/transformers/directives#apply).

### Targeting the Active Slide

To style whichever slide is currently visible without hardcoding page numbers (`.slidev-page-7`), Slidev applies the `.slidev-page-active` class to the current slide wrapper inside `#slideshow`:

```css
.slidev-page-active .my-element {
  color: red;
}
```

This includes Play mode, the main Presenter view, and single-slide print/export views rendered through the slideshow (such as `/2?print=true` or `--per-slide`). It is not applied to overview thumbnails, Presenter Next previews, or standalone `/print` and `/export` frames.

## `index.html`

Pattern: `index.html`

The `index.html` provides the ability to inject meta tags and/or scripts to the main `index.html`

For example, for the following custom `index.html`:

```html [index.html]
<head>
  <link rel="preconnect" href="https://fonts.gstatic.com">
  <link href="https://fonts.googleapis.com/css2?family=Fira+Code:wght@400;600&family=Nunito+Sans:wght@200;400;600&display=swap" rel="stylesheet">
</head>

<body>
  <script src="./your-scripts"></script>
</body>
```

The final hosted `index.html` will be:

```html
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <link rel="icon" type="image/png" href="https://cdn.jsdelivr.net/gh/slidevjs/slidev/assets/favicon.png">
  <!-- injected head -->
  <link rel="preconnect" href="https://fonts.gstatic.com">
  <link href="https://fonts.googleapis.com/css2?family=Fira+Code:wght@400;600&family=Nunito+Sans:wght@200;400;600&display=swap" rel="stylesheet">
</head>
<body>
  <div id="app"></div>
  <script type="module" src="__ENTRY__"></script>
  <!-- injected body -->
  <script src="./your-scripts"></script>
</body>
</html>
```

## Global Layers

Pattern: `global-top.vue` | `global-bottom.vue` | `custom-nav-controls.vue` | `slide-top.vue` | `slide-bottom.vue`

<LinkCard link="features/global-layers" />
