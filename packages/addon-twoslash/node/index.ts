import type { ResolvedSlidevOptions, ShikiTransformersHook } from '@slidev/types'
import type { ShikiTransformer } from 'shiki'
import type { Plugin } from 'vite'
import { fileURLToPath } from 'node:url'
import { defineTransformersSetup, defineVitePluginsSetup } from '@slidev/types'

const RE_TWOSLASH = /\btwoslash\b/

export const addonRoot = fileURLToPath(new URL('..', import.meta.url))

// Fix #2202
function transformerTwoslashConditional(): ShikiTransformer {
  return {
    name: 'slidev:twoslash-conditional',
    code: function applyConditionalFlag(this: any, node) {
      if (node.tagName === 'v-menu') {
        if (node.properties[':shown'] === 'true')
          node.properties[':shown'] = '$nav.currentPage === $page'
      }
      else {
        for (const child of node.children) {
          if (child.type === 'element')
            applyConditionalFlag(child)
        }
      }
    },
  }
}

export function createTwoslashShikiHook(): ShikiTransformersHook {
  const transformersCache = new WeakMap<object, Promise<ShikiTransformer[]>>()

  return async (options, { raw }) => {
    const { data: { config }, mode, utils: { shiki, shikiOptions } } = options
    const enabled = config.twoslash === true || config.twoslash === mode
    if (!enabled || !raw || !RE_TWOSLASH.test(raw))
      return

    let promise = transformersCache.get(shiki)
    if (!promise) {
      promise = (async () => {
        const [, , { transformerTwoslash }] = await Promise.all([
          // trigger shiki to load the langs
          shiki.codeToHast('', { lang: 'js', ...shikiOptions }),
          shiki.codeToHast('', { lang: 'ts', ...shikiOptions }),
          import('@shikijs/vitepress-twoslash'),
        ])
        return [
          transformerTwoslash({
            explicitTrigger: true,
            twoslashOptions: {
              compilerOptions: {
                ignoreDeprecations: '6.0',
              },
              handbookOptions: {
                noErrorValidation: true,
              },
            },
          }),
          transformerTwoslashConditional(),
        ]
      })()
      transformersCache.set(shiki, promise)
    }
    return await promise
  }
}

export const twoslashShikiHook = createTwoslashShikiHook()

export const setupTransformers = defineTransformersSetup(() => ({
  shiki: [twoslashShikiHook],
}))

export function createTwoslashConfigPlugin(options: ResolvedSlidevOptions): Plugin {
  return {
    name: 'slidev:addon-twoslash-config',
    async config() {
      return await options.utils?.createAddonDepsConfig?.({
        root: addonRoot,
        packageName: '@slidev/addon-twoslash',
        exclude: ['@shikijs/vitepress-twoslash/client'],
      })
    },
  }
}

export const setupVitePlugins = defineVitePluginsSetup(options => [
  createTwoslashConfigPlugin(options),
])
