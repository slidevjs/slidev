import type { ResolvedSlidevOptions } from '@slidev/types'
import type { Plugin } from 'vite'
import { fileURLToPath } from 'node:url'
import { defineVitePluginsSetup } from '@slidev/types'

const RE_ADDON_ANIME = /^@slidev\/addon-anime$/

export const addonRoot = fileURLToPath(new URL('..', import.meta.url))
const clientEntry = fileURLToPath(new URL('../client/index.ts', import.meta.url))

export function createAnimeConfigPlugin(options: ResolvedSlidevOptions): Plugin {
  return {
    name: 'slidev:addon-anime-config',
    async config() {
      const depsConfig = await options.utils?.createAddonDepsConfig?.({
        root: addonRoot,
        packageName: '@slidev/addon-anime',
        exclude: ['@slidev/addon-anime', 'animejs'],
      })
      return {
        ...depsConfig,
        resolve: {
          alias: [
            {
              find: RE_ADDON_ANIME,
              replacement: clientEntry,
            },
          ],
        },
      }
    },
  }
}

export const setupVitePlugins = defineVitePluginsSetup(options => [
  createAnimeConfigPlugin(options),
])
