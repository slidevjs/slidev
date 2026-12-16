import type { ResolvedSlidevOptions } from '@slidev/types'
import type { Plugin } from 'vite'
import { fileURLToPath } from 'node:url'
import { defineVitePluginsSetup } from '@slidev/types'

export const addonRoot = fileURLToPath(new URL('..', import.meta.url))

export function createVueuseMotionConfigPlugin(options: ResolvedSlidevOptions): Plugin {
  return {
    name: 'slidev:addon-vueuse-motion-config',
    async config() {
      return await options.utils?.createAddonDepsConfig?.({
        root: addonRoot,
        packageName: '@slidev/addon-vueuse-motion',
        exclude: ['@vueuse/motion'],
      })
    },
  }
}

export const setupVitePlugins = defineVitePluginsSetup(options => [
  createVueuseMotionConfigPlugin(options),
])
