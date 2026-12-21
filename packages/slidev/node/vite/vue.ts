import type { ResolvedSlidevOptions, SlidevPluginOptions } from '@slidev/types'
import type { Plugin } from 'vite'
import Vue from '@vitejs/plugin-vue'
import { transformVClickMount } from './vClickMount'

const RE_VUE_EXT = /\.vue$/
const RE_VUE_QUERY_VUE = /\.vue\?vue/
const RE_VUE_QUERY_V = /\.vue\?v=/
const RE_MD_EXT = /\.md$/
const RE_MD_QUERY_VUE = /\.md\?vue/

export function createVuePlugin(
  options: ResolvedSlidevOptions,
  pluginOptions: SlidevPluginOptions = {},
): Plugin {
  const {
    vue: vueOptions = {},
  } = pluginOptions

  return Vue({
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
          return Boolean(
            options.utils?.vueCustomElements?.has(tag)
            || vueOptions?.template?.compilerOptions?.isCustomElement?.(tag),
          )
        },
      },
    },
  })
}
