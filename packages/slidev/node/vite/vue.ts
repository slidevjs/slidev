import type { ResolvedSlidevOptions, SlidevPluginOptions } from '@slidev/types'
import type { Plugin, ResolvedConfig } from 'vite'
import Vue from '@vitejs/plugin-vue'
import { transformVClickMount } from './vClickMount'

const RE_VUE_EXT = /\.vue$/
const RE_VUE_QUERY_VUE = /\.vue\?vue/
const RE_VUE_QUERY_V = /\.vue\?v=/
const RE_MD_EXT = /\.md$/
const RE_MD_QUERY_VUE = /\.md\?vue/
const RE_JSX_TSX = /\.[jt]sx(?:$|[?&])/
const RE_JSX_SSR_HELPER = /^\/__vue-jsx-ssr-register-helper$/

const customElements = new Set([
  // katex
  'annotation',
  'math',
  'menclose',
  'mfrac',
  'mglyph',
  'mi',
  'mlabeledtr',
  'mn',
  'mo',
  'mover',
  'mpadded',
  'mphantom',
  'mroot',
  'mrow',
  'mspace',
  'msqrt',
  'mstyle',
  'msub',
  'msubsup',
  'msup',
  'mtable',
  'mtd',
  'mtext',
  'mtr',
  'munder',
  'munderover',
  'semantics',
])

export async function createVuePlugin(
  _options: ResolvedSlidevOptions,
  pluginOptions: SlidevPluginOptions,
): Promise<Plugin[]> {
  const {
    vue: vueOptions = {},
    vuejsx: vuejsxOptions = {},
  } = pluginOptions

  const VuePlugin = Vue({
    include: [
      RE_VUE_EXT,
      RE_VUE_QUERY_VUE,
      RE_VUE_QUERY_V,
      RE_MD_EXT,
      RE_MD_QUERY_VUE,
    ],
    exclude: [],
    ...vueOptions,
    template: {
      ...vueOptions?.template,
      compilerOptions: {
        ...vueOptions?.template?.compilerOptions,
        nodeTransforms: [
          transformVClickMount,
          ...vueOptions?.template?.compilerOptions?.nodeTransforms ?? [],
        ],
        isCustomElement(tag) {
          return customElements.has(tag) || vueOptions?.template?.compilerOptions?.isCustomElement?.(tag)
        },
      },
    },
  })
  const VueJsxPlugin = vuejsxOptions.include
    ? (await import('@vitejs/plugin-vue-jsx')).default(vuejsxOptions)
    : createLazyVueJsxPlugin(vuejsxOptions)

  return [
    VueJsxPlugin,
    VuePlugin,
  ]
}

function parseDefine(v: unknown) {
  try {
    return typeof v === 'string'
      ? JSON.parse(v)
      : v
  }
  catch {
    return v
  }
}

function getHookHandler<T extends (...args: any[]) => any>(hook: T | { handler: T } | undefined): T | undefined {
  return typeof hook === 'function'
    ? hook
    : hook?.handler
}

/**
 * Defer importing `@vitejs/plugin-vue-jsx` (and `@babel/core`) until a `.jsx`/`.tsx`
 * module is actually transformed. Preserves the exact Vite `config()` defaults so
 * Oxc/esbuild and optimizeDeps stay configured identically.
 */
function createLazyVueJsxPlugin(vuejsxOptions: NonNullable<SlidevPluginOptions['vuejsx']>): Plugin {
  let resolvedConfig: ResolvedConfig | undefined
  let resolvedConfigCtx: any
  let realPluginPromise: Promise<Plugin> | undefined

  function recordResolvedConfig(ctx: unknown, config: ResolvedConfig) {
    resolvedConfigCtx = ctx
    resolvedConfig = config
  }

  function getRealPlugin() {
    realPluginPromise ??= import('@vitejs/plugin-vue-jsx').then((mod) => {
      const plugin = mod.default(vuejsxOptions) as Plugin
      if (resolvedConfig)
        getHookHandler(plugin.configResolved)?.call(resolvedConfigCtx, resolvedConfig)
      return plugin
    })
    return realPluginPromise
  }

  return {
    name: 'vite:vue-jsx',
    config(config) {
      const isRolldownVite = this && 'rolldownVersion' in this.meta
      return {
        [isRolldownVite ? 'oxc' : 'esbuild']: vuejsxOptions.tsTransform === 'built-in'
          ? { exclude: /\.jsx?$/ }
          : { include: /\.ts$/ },
        define: {
          __VUE_OPTIONS_API__: parseDefine(config.define?.__VUE_OPTIONS_API__) ?? true,
          __VUE_PROD_DEVTOOLS__: parseDefine(config.define?.__VUE_PROD_DEVTOOLS__) ?? false,
          __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: parseDefine(config.define?.__VUE_PROD_HYDRATION_MISMATCH_DETAILS__) ?? false,
        },
        optimizeDeps: isRolldownVite
          ? {
              rolldownOptions: {
                transform: { jsx: 'preserve' },
              },
            }
          : {},
      }
    },
    configResolved(config) {
      recordResolvedConfig(this, config)
    },
    resolveId: {
      filter: { id: RE_JSX_SSR_HELPER },
      async handler(id, importer, options) {
        return getHookHandler((await getRealPlugin()).resolveId)?.call(this, id, importer, options)
      },
    },
    load: {
      filter: { id: RE_JSX_SSR_HELPER },
      async handler(id, options) {
        return getHookHandler((await getRealPlugin()).load)?.call(this, id, options)
      },
    },
    transform: {
      order: vuejsxOptions.tsTransform === 'built-in'
        ? 'pre'
        : undefined,
      filter: { id: RE_JSX_TSX },
      async handler(code, id, options) {
        return getHookHandler((await getRealPlugin()).transform)?.call(this, code, id, options)
      },
    },
  }
}
