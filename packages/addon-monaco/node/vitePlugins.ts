import type { ResolvedSlidevOptions } from '@slidev/types'
import type { Plugin } from 'vite'
import { defineVitePluginsSetup } from '@slidev/types'
import { addonRoot, createMonacoTypesLoader } from './monacoTypes'
import { createMonacoWriterPlugin } from './monacoWrite'
import { createPatchMonacoSourceMapPlugin } from './patchMonacoSourceMap'
import { createMonacoVirtualPlugin, VIRTUAL_MONACO_RUN_DEPS_ID, VIRTUAL_MONACO_TYPES_ID } from './virtual'

const RE_MONACO_EDITOR = /\/monaco-editor(?:-core)?\//
const RE_MONACO_BLOCK_LANG = /^`{3,}([^`\s{]+)(?:[ \t][^{\n]*)?\{[^}\n]*\bmonaco(?:-run|-diff|-write)?\b/gm

export function extractMonacoBlockLanguages(options: ResolvedSlidevOptions): string[] {
  const langs: string[] = []
  for (const slide of options.data.slides) {
    const raw = slide.source?.raw
    if (!raw)
      continue
    for (const match of raw.matchAll(RE_MONACO_BLOCK_LANG)) {
      if (match[1])
        langs.push(match[1])
    }
  }
  return langs
}

export function createMonacoConfigPlugin(options: ResolvedSlidevOptions): Plugin {
  return {
    name: 'slidev:addon-monaco-config',
    async config() {
      const depsConfig = await options.utils?.createAddonDepsConfig?.({
        root: addonRoot,
        packageName: '@slidev/addon-monaco',
        include: ['@typescript/ata', 'typescript'],
        exclude: ['@shikijs/monaco', 'monaco-editor'],
      })

      return {
        ...depsConfig,
        define: {
          __SLIDEV_FEATURE_MONACO_TYPES_CDN__: JSON.stringify(options.data.config.monacoTypesSource === 'cdn'),
        },
        build: {
          rolldownOptions: {
            output: {
              codeSplitting: {
                groups: [
                  {
                    name: 'monaco/bundled-types',
                    test: id => id.startsWith('/@slidev-monaco-types/') || id.includes('/@slidev/monaco-types') || id.endsWith('?monaco-types&raw'),
                    includeDependenciesRecursively: false,
                  },
                  {
                    name: 'monaco/editor',
                    test: RE_MONACO_EDITOR,
                    includeDependenciesRecursively: false,
                  },
                ],
              },
            },
          },
        },
      }
    },
  }
}

export default defineVitePluginsSetup((options) => {
  options.utils?.hmrVirtualModules?.add(VIRTUAL_MONACO_TYPES_ID)
  options.utils?.hmrVirtualModules?.add(VIRTUAL_MONACO_RUN_DEPS_ID)
  options.utils?.shikiBundledLangs?.push(extractMonacoBlockLanguages)

  return [
    createMonacoConfigPlugin(options),
    createMonacoVirtualPlugin(options),
    createMonacoTypesLoader(options),
    createMonacoWriterPlugin(options),
    createPatchMonacoSourceMapPlugin(),
  ]
})
