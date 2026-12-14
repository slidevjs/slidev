import type { KatexSetup, ResolvedSlidevOptions } from '@slidev/types'
import type { KatexOptions } from 'katex'
import { defineTransformersSetup } from '@slidev/types'
import MarkdownItKatex from './katex'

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

export { MarkdownItKatex }
