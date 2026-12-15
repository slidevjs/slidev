# Layouts

This page lists all the built-in layouts provided by Slidev. These layouts can be used via the `layout` option in the frontmatters of your slides.

Note that <LinkInline link="guide/theme-addon" /> may provide additional layouts or override the existing ones. To add your own layouts, see <LinkInline link="guide/write-layout" />.

## `center`

Displays the content in the middle of the screen.

<LayoutIllustration name="center" />

## `cover`

Used to display the cover page for the presentation, may contain the presentation title, contextualization, etc.

<LayoutIllustration name="cover" />

## `default`

The most basic layout, to display any kind of content.

<LayoutIllustration name="default" />

## `end`

The final page for the presentation.

<LayoutIllustration name="end" />

## `fact`

To show some fact or data with a lot of prominence on the screen.

<LayoutIllustration name="fact" />

## `full`

Use all the space of the screen to display the content.

<LayoutIllustration name="full" />

## `image-left`

Shows an image on the left side of the screen, the content will be placed on the right side.

<LayoutIllustration name="image-left" />

### Usage

```yaml
---
layout: image-left

# the image source
image: /path/to/the/image

# a custom class name to the content
class: my-cool-content-on-the-right
---
```

You can also pass an object to `image` (`{ src, width, height, style, class }`) to customize the image element and column size. In `image-left` and `image-right`, `width` sets the image column width (a CSS length or percentage string such as `320px` or `30%`, or a pixel number; defaults to `50%`; use `0px` for a zero-width column). `height`, `style`, and `class` are applied directly to the image element:

```yaml
---
layout: image-left

image:
  src: /path/to/the/image
  width: 30%
  height: 100%
  class: rounded-xl
  style:
    opacity: 0.9

# a custom class name to the content
class: my-cool-content-on-the-right
---
```

## `image-right`

Shows an image on the right side of the screen, the content will be placed on the left side.

<LayoutIllustration name="image-right" />

### Usage

```yaml
---
layout: image-right

# the image source (string or { src, width, height, style, class })
image: /path/to/the/image

# a custom class name to the content
class: my-cool-content-on-the-left
---
```

## `image`

Shows an image as the main content of the page.

<LayoutIllustration name="image" />

### Usage

```yaml
---
layout: image

# the image source (string or { src, width, height, style, class })
image: /path/to/the/image
---
```

You can change the default background size (`cover`) by adding the `backgroundSize` attribute:

```yaml
---
layout: image
image: /path/to/the/image
backgroundSize: contain
---
```

```yaml
---
layout: image-left
image: /path/to/the/image
backgroundSize: 20em 70%
---
```

By default, the `image` layout renders the content in white (`imageForeground: light`), which reads well on dark images. Set `imageForeground: dark` to drop that override and keep the theme's text color instead, for example on a light image. The theme color still follows dark mode, so in dark mode the text stays light:

```yaml
---
layout: image
image: /path/to/the/image
imageForeground: dark
---
```

## `iframe-left`

Shows a web page on the left side of the screen, the content will be placed on the right side.

<LayoutIllustration name="iframe-left" />

### Usage

```yaml
---
layout: iframe-left

# the web page source
url: https://github.com/slidevjs/slidev

# a custom class name to the content
class: my-cool-content-on-the-right
---
```

## `iframe-right`

Shows a web page on the right side of the screen, the content will be placed on the left side.

<LayoutIllustration name="iframe-right" />

### Usage

```yaml
---
layout: iframe-right

# the web page source
url: https://github.com/slidevjs/slidev

# a custom class name to the content
class: my-cool-content-on-the-left
---
```

## `iframe`

Shows a web page as the main content of the page.

<LayoutIllustration name="iframe" />

### Usage

```yaml
---
layout: iframe

# the web page source
url: https://github.com/slidevjs/slidev
---
```

## `intro`

To introduce the presentation, usually with the presentation title, a short description, the author, etc.

<LayoutIllustration name="intro" />

## `none`

A layout without any existing styling.

<LayoutIllustration name="none" />

## `quote`

To display a quotation with prominence.

<LayoutIllustration name="quote" />

## `section`

Used to mark the beginning of a new presentation section.

<LayoutIllustration name="section" />

## `statement`

Make an affirmation/statement as the main page content.

<LayoutIllustration name="statement" />

## `two-cols`

Separates the page content in two columns.

<LayoutIllustration name="two-cols" />

### Usage

```md
---
layout: two-cols
---

# Left

This shows on the left

::right::

# Right

This shows on the right
```

## `two-cols-header`

Separates the upper and lower lines of the page content, and the second line separates the left and right columns.

<LayoutIllustration name="two-cols-header" />

### Usage

```md
---
layout: two-cols-header
---

This spans both

::left::

# Left

This shows on the left

::right::

# Right

This shows on the right

<style>
.two-cols-header {
  column-gap: 20px; /* Adjust the gap size as needed */
}
</style>
```
