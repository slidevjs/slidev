import type { ResolvedSlidevOptions } from '@slidev/types'
import type { Plugin } from 'vite'
import { fileURLToPath } from 'node:url'
import { defineVitePluginsSetup } from '@slidev/types'
import { isSafeDrawingKey, loadDrawings, writeDrawings } from './drawings'

export const addonRoot = fileURLToPath(new URL('..', import.meta.url))

export { isSafeDrawingKey, loadDrawings, writeDrawings }

export function createDrawingConfigPlugin(options: ResolvedSlidevOptions): Plugin {
  return {
    name: 'slidev:addon-drawing-config',
    async config() {
      return await options.utils?.createAddonDepsConfig?.({
        root: addonRoot,
        packageName: '@slidev/addon-drawing',
        exclude: ['drauu'],
      })
    },
  }
}

export const setupVitePlugins = defineVitePluginsSetup((options) => {
  options.utils?.serverRefs?.set('drawings', {
    initial: () => loadDrawings(options),
    onChanged(data, patch) {
      if (options.data.config.drawings.persist)
        writeDrawings(options, patch ?? data)
    },
  })

  return [
    createDrawingConfigPlugin(options),
  ]
})
