import type { KatexSetup, ResolvedSlidevOptions } from '@slidev/types'
import type { KatexOptions } from 'katex'
import { defineCodeblockTransformer, defineTransformersSetup, defineVitePluginsSetup } from '@slidev/types'
import MarkdownItKatex, { renderKatexBlock, renderKatexString } from './katex'

const RE_KATEX_CODEBLOCK_INFO = /^katex(?:\s+(\{[^\n]*\}))?\s*$/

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

export const katexCodeblockTransformer = defineCodeblockTransformer(async ({ info, code, options }) => {
  const headmatter = options.data.headmatter
  const katexConfig = headmatter?.katex ?? (headmatter?.config as Record<string, unknown> | undefined)?.katex
  if (katexConfig === false)
    return
  const match = RE_KATEX_CODEBLOCK_INFO.exec(info)
  if (!match)
    return
  const katexOptions = options.utils?.katexOptions ?? await setupKatex(options)
  return renderKatexBlock(code, match[1] ?? '', katexOptions)
})

export const setupTransformers = defineTransformersSetup(() => ({
  codeblocks: [katexCodeblockTransformer],
  markdown: [
    async (md, options) => {
      if (options.data.config.math === 'typst' || options.data.config.math === false)
        return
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

export { MarkdownItKatex, renderKatexBlock, renderKatexString }
