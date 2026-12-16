import type { ResolvedSlidevOptions } from '@slidev/types'
import type { Plugin } from 'vite'
import { fileURLToPath } from 'node:url'
import { defineVitePluginsSetup } from '@slidev/types'

export const addonRoot = fileURLToPath(new URL('..', import.meta.url))

export function createRecordingConfigPlugin(options: ResolvedSlidevOptions): Plugin {
  return {
    name: 'slidev:addon-recording-config',
    async config() {
      return await options.utils?.createAddonDepsConfig?.({
        root: addonRoot,
        packageName: '@slidev/addon-recording',
        include: ['@fix-webm-duration/fix', 'recordrtc'],
        exclude: ['@sapphi-red/web-noise-suppressor'],
      })
    },
  }
}

export const setupVitePlugins = defineVitePluginsSetup(options => [
  createRecordingConfigPlugin(options),
])
