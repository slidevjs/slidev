import type { BuiltinLayouts } from './builtin-layouts'
import type { SlidevThemeConfig } from './types'

export type CameraAnchor = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right'

/**
 * Position and size of the camera view overlay, in slide-canvas pixels
 */
export interface CameraConfig {
  /**
   * Horizontal position in canvas pixels from the left of the slide, or a named corner anchor
   */
  x?: number | CameraAnchor
  /**
   * Vertical position in canvas pixels from the top of the slide
   */
  y?: number
  /**
   * Diameter of the camera bubble in canvas pixels
   */
  size?: number
  /**
   * Named corner of the slide (`top-left`, `top-right`, `bottom-left`, `bottom-right`)
   */
  position?: CameraAnchor
}

export interface Headmatter extends HeadmatterConfig, Omit<Frontmatter, 'title' | 'transition' | 'nested'> {
  /**
   * Default frontmatter options applied to all slides
   */
  defaults?: Frontmatter
}

export interface HeadmatterConfig extends TransitionOptions {
  /**
   * Title of the slides
   */
  title?: string
  /**
   * String template to compose title
   *
   * @example "%s - Slidev" - to suffix " - Slidev" to all pages
   * @default '%s - Slidev'
   */
  titleTemplate?: string
  /**
   * Theme to use for the slides
   *
   * See https://sli.dev/guide/theme-addon#use-theme
   * @default 'default'
   */
  theme?: string
  /**
   * List of Slidev addons
   *
   * @default []
   */
  addons?: string[]
  /**
   * Download remote assets in local using vite-plugin-remote-assets
   *
   * @default false
   */
  remoteAssets?: boolean | 'dev' | 'build'
  /**
   * Show a download button in the SPA build,
   * could also be a link to custom pdf
   *
   * @default false
   */
  download?: boolean | string
  /**
   * Show a copy button in code blocks
   *
   * @default true
   */
  codeCopy?: boolean
  /**
   * Show copy button in magic move code blocks
   *
   * `'final'` for only show copy button on the final step
   * `'always'` or `true` for show copy button on all steps
   *
   * @default true
   */
  magicMoveCopy?: boolean | 'final' | 'always'
  /**
   * The author of the slides
   */
  author?: string
  /**
   * Information shows on the built SPA
   * Can be a markdown string
   *
   * @default false
   */
  info?: string | boolean
  /**
   * Prefer highlighter
   *
   * See https://sli.dev/custom/config-highlighter.html
   * @default shiki
   */
  highlighter?: 'shiki'
  /**
   * Enable Twoslash
   *
   * @default true
   */
  twoslash?: boolean | 'dev' | 'build'
  /**
   * Show line numbers in code blocks
   *
   * @default false
   */
  lineNumbers?: boolean
  /**
   * Color scheme for slides. Use `auto` to follow the system preference,
   * `light` or `dark` to force a scheme, or `light dark` / `dark light`
   * to choose a default while allowing users to switch.
   *
   * @default 'auto'
   */
  colorSchema?: 'dark' | 'light' | 'all' | 'auto' | 'light dark' | 'dark light'
  /**
   * Router mode for vue-router
   *
   * - `history`: the slide number is reflected in the URL path
   * - `hash`: hash-based routing, for static hosts or subdirectory deploys
   * - `memory`: routing is kept in memory, so the URL never reflects the slide number and cannot be used to navigate — useful for kiosk or externally driven "follower" decks (deep-links, `/presenter`, `/overview` and export-by-URL are unavailable)
   *
   * @default 'history'
   */
  routerMode?: 'hash' | 'history' | 'memory'
  /**
   * Ignore repeated forward navigation within this many milliseconds.
   * The first advance is immediate. Set to 0 to disable.
   *
   * @default 0
   */
  advanceDebounce?: number
  /**
   * Aspect ratio for slides
   * should be like `16/9` or `1:1`
   *
   * @default '16/9'
   */
  aspectRatio?: number | string
  /**
   * The actual width for slides canvas.
   * unit in px.
   *
   * @default '980'
   */
  canvasWidth?: number
  /**
   * Controls whether texts in slides are selectable
   *
   * @default true
   */
  selectable?: boolean
  /**
   * Configure for themes, will inject intro root styles as
   * `--slidev-theme-x` for attribute `x`
   *
   * This allows themes to have customization options in frontmatter
   * Refer to themes' document for options avaliable
   *
   * @default {}
   */
  themeConfig?: SlidevThemeConfig
  /**
   * Configure fonts for the slides and app
   *
   * @default {}
   */
  fonts?: FontOptions
  /**
   * Configure the icon for app
   *
   * @default 'https://cdn.jsdelivr.net/gh/slidevjs/slidev/assets/favicon.png'
   */
  favicon?: string
  /**
   * Options for drawings
   *
   * @default {}
   */
  drawings?: DrawingsOptions
  /**
   * URL of PlantUML server used to render diagrams
   *
   * @default https://www.plantuml.com/plantuml
   */
  plantUmlServer?: string
  /**
   * Enable slides recording
   *
   * @default 'dev'
   */
  record?: boolean | 'dev' | 'build'
  /**
   * Default position and size of the camera view overlay, in slide-canvas pixels
   *
   * @default {}
   */
  camera?: CameraConfig
  /**
   * Expose the server to inbound requests (listen to `0.0.0.0`)
   *
   * Pass a string to set the password for accessing presenter mode.
   *
   * @default false
   */
  remote?: string | boolean
  /**
   * Engine for Atomic CSS
   *
   * See https://unocss.dev/
   * @deprecated
   * @default 'unocss'
   */
  css?: 'unocss'
  /**
   * Enable presenter mode
   *
   * @default true
   */
  presenter?: boolean | 'dev' | 'build'
  /**
   * Enable browser exporter
   *
   * @default 'dev'
   */
  browserExporter?: boolean | 'dev' | 'build'
  /**
   * Attributes to apply to the HTML element
   *
   * @default {}
   */
  htmlAttrs?: Record<string, string>
  /**
   * Suppport Comark syntax
   *
   * https://comark.dev/syntax/markdown
   *
   * @default false
   */
  comark?: boolean
  /**
   * @deprecated MDC is now Comark. Use the `comark` option instead
   * @default false
   */
  mdc?: boolean
  /**
   * Enable built-in editor
   *
   * @default true
   */
  editor?: boolean
  /**
   * Enable the MCP (Model Context Protocol) server endpoint on the dev server,
   * allowing AI agents to inspect and edit the slides
   *
   * @default true
   */
  mcp?: boolean
  /**
   * Enable context menu
   *
   * @default true
   */
  contextMenu?: boolean | 'dev' | 'build' | null
  /**
   * Enable wake lock
   */
  wakeLock?: boolean | 'dev' | 'build'
  /**
   * Enable PWA support: a service worker precaches all deck assets on first
   * load so a served deck works fully offline afterward. Heavy; opt-in.
   * @default false
   */
  pwa?: boolean | 'dev' | 'build'
  /**
   * Math renderer for `$...$` and `$$...$$` expressions.
   *
   * - `'katex'` (default): LaTeX math rendered with KaTeX (`@slidev/addon-katex`)
   * - `'typst'`: Typst math rendered with `@slidev/addon-typst`
   * - `false`: disable math rendering
   *
   * @default 'katex'
   */
  math?: 'katex' | 'typst' | false
  /**
   * Configure Typst rendering for ```` ```typst ```` code blocks and Typst math,
   * or set to `false` to disable automatic ```` ```typst ```` code block rendering.
   *
   * @default null
   */
  typst?: boolean | TypstConfig | null
  /**
   * Force the filename used when exporting the presentation.
   * The extension, e.g. .pdf, gets automatically added.
   *
   * @default ''
   */
  exportFilename?: string | null
  /**
   * Enable Monaco
   *
   * See https://sli.dev/custom/config-monaco.html
   * @default true
   */
  monaco?: boolean | 'dev' | 'build'
  /**
   * Where to load monaco types from
   *
   * - `cdn` - load from CDN with `@typescript/ata`
   * - `local` - load from local node_modules
   *
   * @default 'local'
   */
  monacoTypesSource?: 'cdn' | 'local' | 'none'
  /**
   * Additional node packages to load as monaco types
   *
   * @default []
   */
  monacoTypesAdditionalPackages?: string[]
  /**
   * Packages to ignore when loading monaco types
   *
   * @default []
   */
  monacoTypesIgnorePackages?: string[]
  /**
   * Additional local modules to load as dependencies of monaco runnable
   *
   * @default []
   */
  monacoRunAdditionalDeps?: string[]
  /**
   * Whether to run monaco runnable code in strict mode
   *
   * @default true
   */
  monacoRunUseStrict?: boolean
  /**
   * Seo meta tags settings
   *
   * @default {}
   */
  seoMeta?: SeoMeta
  /**
   * Auto replace words with `<ruby>` tags in notes
   *
   * @default {}
   *
   * @example
   * ```yaml
   * notesAutoRuby:
   *   大丈夫: だいじょうぶ
   * ```
   */
  notesAutoRuby?: Record<string, string>
  /**
   * The expected duration of the slide
   *
   * @example
   * ```yaml
   * duration: 35min
   * ```
   *
   * @default '30min'
   */
  duration?: string | number
  /**
   * Timer mode
   *
   * @default 'stopwatch'
   */
  timer?: 'stopwatch' | 'countdown'
  /**
   * Duration for shiki magic move transitions in milliseconds
   *
   * @default 800
   */
  magicMoveDuration?: number
  /**
   * Configure Shiki
   *
   * @default {}
   */
  shiki?: ShikiOptions
  /**
   * Default click animation for the slides
   */
  clickAnimation?: string
  /**
   * Preload images extracted from slides for faster navigation.
   *
   * - `true` - enable with default look-ahead of 3 slides
   * - `false` - disable image preloading
   * - `{ ahead: number }` - enable with custom look-ahead window
   *
   * @default true
   */
  preloadImages?: boolean | { ahead?: number }
}

export type ExportClicksOption = boolean | (number | string)[] | string

export interface ExportFrontmatterOptions {
  /**
   * Configure which click steps to export for this slide.
   * - `false`: export only the final click state
   * - `true`: export all click steps
   * - `number[]` or range string (e.g. `'1-3,5-'`, `'last'`): export specific click steps
   */
  clicks?: ExportClicksOption
}

export interface Frontmatter extends TransitionOptions {
  /**
   * Slide layout to use
   *
   * Default to 'cover' for the first slide, 'default' for the rest
   */
  layout?: BuiltinLayouts | string
  /**
   * Custom class added to the slide root element
   */
  class?: string | string[] | Record<string, unknown>
  /**
   * Manually specified the total clicks needed to this slide
   *
   * When not specified, the clicks will be calculated by the usage of v-clicks
   *
   * See https://sli.dev/guide/animations
   */
  clicks?: number
  /**
   * Manually specified the total clicks needed to this slide to start
   *
   * @default 0
   */
  clicksStart?: number
  /**
   * Configure export behavior for this slide.
   * Set to `false` to exclude the slide from exports, or pass an object such as `{ clicks: true | false | number[] | string }`.
   *
   * See https://sli.dev/features/slide-export
   */
  export?: boolean | ExportFrontmatterOptions
  /**
   * Preload the slide when the previous slide is active
   * @default true
   */
  preload?: boolean
  /**
   * Completely hide and disable the slide
   */
  hide?: boolean
  /**
   * Same as `hide`, completely hide and disable the slide
   */
  disabled?: boolean
  /**
   * Hide the slide for the `<Toc>` components
   *
   * See https://sli.dev/builtin/components#toc
   */
  hideInToc?: boolean
  /**
   * Exclude the slide from the total number of slides, e.g. for backup slides at the end of the deck
   *
   * See https://sli.dev/builtin/components#slidestotal
   */
  excludeFromTotal?: boolean
  /**
   * Override the title for the `<TitleRenderer>` and `<Toc>` components
   * Only if `title` has also been declared
   */
  title?: string
  /**
   * Override the title level for the `<TitleRenderer>` and `<Toc>` components
   * Only if `title` has also been declared
   */
  level?: number
  /**
   * Create a route alias that can be used in the URL or with the `<Link>` component
   */
  routeAlias?: string
  /**
   * Custom zoom level for the slide
   * @default 1
   */
  zoom?: number
  /**
   * Position and size of the camera view overlay for this slide, in slide-canvas pixels
   */
  camera?: CameraConfig
  /**
   * Default click animation for the slide
   */
  clickAnimation?: string
  /**
   * Store the positions of draggable elements
   * Normally you don't need to set this manually
   *
   * See https://sli.dev/features/draggable
   */
  dragPos?: Record<string, string>
  /**
   * Place this slide in the next row of the current column in a 2D slide grid
   *
   * See https://sli.dev/features/nested-slides
   * @default false
   */
  nested?: boolean
  /**
   * Includes a markdown file
   *
   * See https://sli.dev/guide/syntax.html#importing-slides
   */
  src?: string
  // /**
  //  * Set time split for the end of the slide
  //  *
  //  * Accepts:
  //  * - 10:05
  //  * - 10m5s
  //  * - +10s (relative to the previous point)
  //  */
  // timesplit?: string
  // /**
  //  * Set title for the time split
  //  *
  //  * Default to slide title
  //  */
  // timesplitTitle?: string
}

export interface DrawingsOptions {
  /**
   * Persist the drawings to disk
   * Passing string to specify the directory (default to `.slidev/drawings`)
   *
   * @default false
   */
  persist?: boolean | string

  /**
   * @default true
   */
  enabled?: boolean | 'dev' | 'build'

  /**
   * Only allow drawing from presenter mode
   *
   * @default false
   */
  presenterOnly?: boolean

  /**
   * Sync drawing for all instances
   *
   * @default true
   */
  syncAll?: boolean
}

export interface TypstConfig {
  /**
   * Typst code prepended before every compiled Typst block or math expression.
   */
  prelude?: string
  /**
   * Key-value inputs passed to Typst via `sys.inputs`.
   */
  inputs?: Record<string, string>
}

export interface FontOptions {
  /**
   * Sans serif fonts (default fonts for most text)
   */
  sans?: string | string[]
  /**
   * Serif fonts
   */
  serif?: string | string[]
  /**
   * Monospace fonts, for code blocks and etc.
   */
  mono?: string | string[]
  /**
   * Math fonts, for browser-rendered MathML.
   * Excluded from webfont provider requests by default.
   */
  math?: string | string[]
  /**
   * Font family role to use by default for the page body
   *
   * @default 'sans'
   */
  body?: 'sans' | 'serif' | 'mono'
  /**
   * Load webfonts for custom CSS (does not apply anywhere by default)
   */
  custom?: string | string[]
  /**
   * Weights for fonts
   *
   * @default [200, 400, 600]
   */
  weights?: string | (string | number)[]
  /**
   * Import italic fonts
   *
   * @default false
   */
  italic?: boolean
  /**
   * @default 'google'
   */
  provider?: 'none' | 'google' | 'coollabs'
  /**
   * Specify web fonts names, will detect from `sans`, `mono`, `serif` if not provided
   */
  webfonts?: string[]
  /**
   * Specify local fonts names, be excluded from webfonts
   */
  local?: string[]
  /**
   * Use fonts fallback
   *
   * @default true
   */
  fallbacks?: boolean
  /**
   * Preload declared web font faces at startup to prevent FOUT on clicks
   *
   * @default true
   */
  preload?: boolean
}

export interface ShikiOptions {
  /**
   * Options passed to Shiki Magic Move for customizing code transition animations
   *
   * See https://shiki.style/packages/magic-move#options for the full list of options
   *
   * @default {}
   */
  magicMove?: ShikiMagicMoveOptions
}

export interface ShikiMagicMoveOptions {
  /**
   * Ratio of the duration to delay the move animation
   *
   * @default 0.3
   */
  delayMove?: number
  /**
   * Ratio of the duration to delay the leave animation
   *
   * @default 0
   */
  delayLeave?: number
  /**
   * Ratio of the duration to delay the enter animation
   *
   * @default 0.7
   */
  delayEnter?: number
  /**
   * Ratio of the duration to delay the container animation
   *
   * @default 0.4
   */
  delayContainer?: number
  /**
   * Easing function, in the CSS `transition-timing-function` format
   *
   * @default 'ease'
   */
  easing?: string
  /**
   * Apply animation to the container
   *
   * @default false
   */
  animateContainer?: boolean
  /**
   * Apply styles (color and background) to the container
   *
   * @default true
   */
  containerStyle?: boolean
  /**
   * Stagger the animation of the tokens, in milliseconds
   *
   * @default 1
   */
  stagger?: number
  /**
   * Split the tokens at the edge of diff chunks
   *
   * @default false
   */
  splitTokens?: boolean
  /**
   * Enhance the matching algorithm to match tokens that has same content
   */
  enhanceMatching?: boolean
}

export type BuiltinSlideTransition = 'fade' | 'fade-out' | 'slide-up' | 'slide-down' | 'slide-left' | 'slide-right' | 'view-transition'

export interface TransitionOptions {
  /**
   * Page transition, powered by Vue's `<TransitionGroup/>`
   *
   * Built-in transitions:
   * - fade
   * - fade-out
   * - slide-left
   * - slide-right
   * - slide-up
   * - slide-down
   * - view-transition
   *
   * See https://sli.dev/guide/animations.html#pages-transitions
   *
   * See https://vuejs.org/guide/built-ins/transition.html
   */
  transition?: BuiltinSlideTransition | string | TransitionGroupProps | null
}

export interface TransitionGroupProps {
  appear?: boolean
  persisted?: boolean
  tag?: string
  moveClass?: string
  css?: boolean
  duration?: number | {
    enter: number
    leave: number
  }
  enterFromClass?: string
  enterActiveClass?: string
  enterToClass?: string
  appearFromClass?: string
  appearActiveClass?: string
  appearToClass?: string
  leaveFromClass?: string
  leaveActiveClass?: string
  leaveToClass?: string
}

/**
 * The following type should map to unhead MataFlat type
 */
export interface SeoMeta {
  ogTitle?: string
  ogDescription?: string
  ogImage?: string
  ogUrl?: string
  twitterCard?: 'summary' | 'summary_large_image' | 'app' | 'player'
  twitterSite?: string
  twitterTitle?: string
  twitterDescription?: string
  twitterImage?: string
  twitterUrl?: string
}
