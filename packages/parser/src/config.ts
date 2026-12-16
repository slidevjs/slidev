import type { DrawingsOptions, FontOptions, ResolvedDrawingsOptions, ResolvedExportOptions, ResolvedFontOptions, SlidevConfig, SlidevThemeMeta } from '@slidev/types'
import { toArray, uniq } from '@antfu/utils'
import { parseAspectRatio } from './utils'

const RE_QUOTED_STRING = /^(['"]).*\1$/
const RE_FILENAME_STEM = /([^\\/]+?)(?:\.\w+)?$/

export function getDefaultConfig(): SlidevConfig {
  return {
    theme: 'default',
    title: 'Slidev',
    titleTemplate: '%s - Slidev',
    addons: [],
    remoteAssets: false,
    monaco: true,
    monacoTypesSource: 'local',
    monacoTypesAdditionalPackages: [],
    monacoTypesIgnorePackages: [],
    monacoRunAdditionalDeps: [],
    monacoRunUseStrict: true,
    download: false,
    export: {} as ResolvedExportOptions,
    info: false,
    highlighter: 'shiki',
    twoslash: true,
    lineNumbers: false,
    colorSchema: 'auto',
    routerMode: 'history',
    advanceDebounce: 0,
    aspectRatio: 16 / 9,
    canvasWidth: 980,
    exportFilename: '',
    selectable: false,
    themeConfig: {},
    fonts: {} as ResolvedFontOptions,
    favicon: 'https://cdn.jsdelivr.net/gh/slidevjs/slidev/assets/favicon.png',
    drawings: {} as ResolvedDrawingsOptions,
    plantUmlServer: 'https://www.plantuml.com/plantuml',
    codeCopy: true,
    magicMoveCopy: true,
    author: '',
    record: 'dev',
    camera: {},
    css: 'unocss',
    presenter: true,
    browserExporter: 'dev',
    htmlAttrs: {},
    transition: null,
    editor: true,
    mcp: true,
    contextMenu: null,
    wakeLock: true,
    pwa: false,
    math: 'katex',
    typst: null,
    remote: false,
    mdc: false,
    comark: false,
    seoMeta: {},
    notesAutoRuby: {},
    duration: '30min',
    timer: 'stopwatch',
    magicMoveDuration: 800,
    shiki: {},
    preloadImages: true,
    clickAnimation: '',
  }
}

export function resolveConfig(headmatter: any, themeMeta: SlidevThemeMeta = {}, filepath?: string, verify = false) {
  const themeHightlighter = ['prism', 'shiki', 'shikiji'].includes(themeMeta.highlighter || '')
    ? themeMeta.highlighter as 'shiki'
    : undefined
  const themeColorSchema = ['light', 'dark'].includes(themeMeta.colorSchema || '')
    ? themeMeta.colorSchema as 'light' | 'dark'
    : undefined

  const defaultConfig = getDefaultConfig()

  const config: SlidevConfig = {
    ...defaultConfig,
    highlighter: themeHightlighter || defaultConfig.highlighter,
    colorSchema: themeColorSchema || defaultConfig.colorSchema,
    ...themeMeta.defaults,
    ...headmatter.config,
    ...headmatter,
    export: resolveExportConfig(
      defaultConfig.export,
      themeMeta.defaults?.export,
      headmatter.config?.export,
      headmatter?.export,
    ),
    fonts: resolveFonts({
      ...defaultConfig.fonts,
      ...themeMeta.defaults?.fonts,
      ...headmatter.config?.fonts,
      ...headmatter?.fonts,
    }),
    drawings: resolveDrawings({
      ...themeMeta.defaults?.drawings,
      ...headmatter.config?.drawings,
      ...headmatter?.drawings,
    }, filepath),
    htmlAttrs: {
      ...defaultConfig.htmlAttrs,
      ...themeMeta.defaults?.htmlAttrs,
      ...headmatter.config?.htmlAttrs,
      ...headmatter?.htmlAttrs,
    },
    themeConfig: {
      ...defaultConfig.themeConfig,
      ...themeMeta.defaults?.themeConfig,
      ...headmatter.config?.themeConfig,
      ...headmatter?.themeConfig,
    },
    camera: {
      ...defaultConfig.camera,
      ...themeMeta.defaults?.camera,
      ...headmatter.config?.camera,
      ...headmatter?.camera,
    },
  }

  // @ts-expect-error compat
  if (config.highlighter === 'shikiji') {
    console.warn(`[slidev] "shikiji" is merged back to "shiki", you can safely change it "highlighter: shiki"`)
    config.highlighter = 'shiki'
  }

  // @ts-expect-error compat
  if (config.highlighter === 'prism')
    throw new Error(`[slidev] "prism" support has been dropped. Please use "highlighter: shiki" instead`)

  if (![
    'dark',
    'light',
    'auto',
    'light dark',
    'dark light',
  ].includes(config.colorSchema)) {
    config.colorSchema = 'auto'
  }
  if (themeColorSchema && config.colorSchema === 'auto')
    config.colorSchema = themeColorSchema

  config.aspectRatio = parseAspectRatio(config.aspectRatio)

  if (verify)
    verifyConfig(config, themeMeta)

  return config
}

export function verifyConfig(
  config: SlidevConfig,
  themeMeta: SlidevThemeMeta = {},
  warn = (v: string) => console.warn(`[slidev] ${v}`),
) {
  const themeHightlighter = themeMeta.highlighter === 'shiki'
    ? themeMeta.highlighter as 'shiki'
    : undefined
  const themeColorSchema = ['light', 'dark'].includes(themeMeta.colorSchema || '')
    ? themeMeta.colorSchema as 'light' | 'dark'
    : undefined

  if (themeColorSchema && config.colorSchema !== themeColorSchema)
    warn(`Color schema "${config.colorSchema}" is not supported by the theme`)

  if (themeHightlighter && config.highlighter !== themeHightlighter)
    warn(`Syntax highlighter "${config.highlighter}" does not supported by the theme`)

  if (config.css !== 'unocss') {
    warn(`Unsupported Atomic CSS engine "${config.css}", fallback to UnoCSS`)
    config.css = 'unocss'
  }
}

export function resolveFonts(fonts: FontOptions = {}): ResolvedFontOptions {
  const {
    fallbacks = true,
    italic = false,
    provider = 'google',
    body = 'sans',
    preload = true,
  } = fonts
  let sans = toArray(fonts.sans).flatMap(i => i.split(',')).map(i => i.trim()).filter(Boolean)
  let serif = toArray(fonts.serif).flatMap(i => i.split(',')).map(i => i.trim()).filter(Boolean)
  let mono = toArray(fonts.mono).flatMap(i => i.split(',')).map(i => i.trim()).filter(Boolean)
  let math = toArray(fonts.math).flatMap(i => i.split(',')).map(i => i.trim()).filter(Boolean)
  const weights = toArray(fonts.weights || '200,400,600').flatMap(i => i.toString().split(',')).map(i => i.trim()).filter(Boolean)
  const custom = toArray(fonts.custom).flatMap(i => i.split(',')).map(i => i.trim()).filter(Boolean)

  const local = toArray(fonts.local).flatMap(i => i.split(',')).map(i => i.trim()).filter(Boolean)
  const webfonts = fonts.webfonts
    ? fonts.webfonts
    : fallbacks
      ? uniq([
          ...sans,
          ...serif,
          ...mono,
          ...custom,
        ]).filter(i => !local.includes(i))
      : []

  function toQuoted(font: string) {
    if (RE_QUOTED_STRING.test(font))
      return font
    return `"${font}"`
  }

  if (fallbacks) {
    sans = uniq([
      ...sans.map(toQuoted),
      'ui-sans-serif',
      'system-ui',
      '-apple-system',
      'BlinkMacSystemFont',
      '"Segoe UI"',
      'Roboto',
      '"Helvetica Neue"',
      'Arial',
      '"Noto Sans"',
      'sans-serif',
      '"Apple Color Emoji"',
      '"Segoe UI Emoji"',
      '"Segoe UI Symbol"',
      '"Noto Color Emoji"',
    ])
    serif = uniq([
      ...serif.map(toQuoted),
      'ui-serif',
      'Georgia',
      'Cambria',
      '"Times New Roman"',
      'Times',
      'serif',
    ])
    mono = uniq([
      ...mono.map(toQuoted),
      'ui-monospace',
      'SFMono-Regular',
      'Menlo',
      'Monaco',
      'Consolas',
      '"Liberation Mono"',
      '"Courier New"',
      'monospace',
    ])
    if (math.length > 0) {
      math = uniq([
        ...math.map(toQuoted),
        'math',
      ])
    }
  }

  return {
    sans,
    serif,
    mono,
    math,
    body,
    webfonts,
    provider,
    local,
    italic,
    weights,
    preload,
  }
}

function resolveExportConfig(...sources: unknown[]): ResolvedExportOptions {
  return Object.assign({}, ...sources.filter(v => typeof v === 'object' && v !== null && !Array.isArray(v)))
}

function resolveDrawings(options: DrawingsOptions = {}, filepath?: string): ResolvedDrawingsOptions {
  const {
    enabled = true,
    persist = false,
    presenterOnly = false,
    syncAll = true,
  } = options

  const persistPath = typeof persist === 'string'
    ? persist
    : persist
      ? `.slidev/drawings${filepath
        ? `/${filepath.match(RE_FILENAME_STEM)?.[1]}`
        : ''}`
      : false

  return {
    enabled,
    persist: persistPath,
    presenterOnly,
    syncAll,
  }
}
