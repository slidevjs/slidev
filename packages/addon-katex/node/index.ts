import type { KatexSetup, ResolvedSlidevOptions } from '@slidev/types'
import type { KatexOptions } from 'katex'
import { defineTransformersSetup, defineVitePluginsSetup } from '@slidev/types'
import MarkdownItKatex from './katex'

export const KATEX_MATHML_ELEMENTS = [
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
]

const katexOptionsCache = new WeakMap<string[], Promise<KatexOptions>>()

export async function setupKatex(options: ResolvedSlidevOptions): Promise<KatexOptions> {
  const roots = options.setupRoots ?? options.roots
  let cached = katexOptionsCache.get(roots)
  if (!cached) {
    cached = (options.utils?.loadSetups?.<KatexSetup>('katex', []) ?? Promise.resolve([]))
      .then((loaded) => {
        const merged = Object.assign({ strict: false }, ...loaded)
        if (options.utils)
          options.utils.katexOptions = merged
        return merged
      })
    katexOptionsCache.set(roots, cached)
  }
  return cached
}

export const setupTransformers = defineTransformersSetup(() => ({
  markdown: [
    async (md, options) => {
      const katexOptions = options.utils?.katexOptions ?? await setupKatex(options)
      md.use(MarkdownItKatex, katexOptions)
    },
  ],
}))

export const setupVitePlugins = defineVitePluginsSetup((options) => {
  for (const tag of KATEX_MATHML_ELEMENTS)
    options.utils?.vueCustomElements?.add(tag)
  return []
})

export { MarkdownItKatex }
