import type { ResolvedSlidevOptions } from '@slidev/types'
import type { Plugin } from 'vite'
import { fileURLToPath } from 'node:url'
import { defineCodeblockTransformer, defineTransformersSetup, defineVitePluginsSetup } from '@slidev/types'
import lz from 'lz-string'

const RE_MERMAID = /^mermaid\s*(\{[^\n]*\})?/

export const addonRoot = fileURLToPath(new URL('..', import.meta.url))

export const mermaidTransformer = defineCodeblockTransformer(async ({ info, code }) => {
  const match = info.match(RE_MERMAID)
  if (!match)
    return
  const [, options] = match
  const optionsProp = options
    ? `v-bind="${options.replaceAll('"', '&quot;')}"`
    : ''
  const encoded = lz.compressToBase64(code.trim())
  return `<Mermaid ${optionsProp} code-lz="${encoded}" />`
})

export const setupTransformers = defineTransformersSetup(() => ({
  codeblocks: [mermaidTransformer],
}))

export function createMermaidConfigPlugin(options: ResolvedSlidevOptions): Plugin {
  return {
    name: 'slidev:addon-mermaid-config',
    async config() {
      return await options.utils?.createAddonDepsConfig?.({
        root: addonRoot,
        packageName: '@slidev/addon-mermaid',
        exclude: ['mermaid'],
      })
    },
  }
}

export const setupVitePlugins = defineVitePluginsSetup(options => [
  createMermaidConfigPlugin(options),
])
