import type { TransformersSetup, TransformersSetupReturn } from '@slidev/types'
import { loadSetups } from './load'

const cache = new WeakMap<string[], Promise<TransformersSetupReturn>>()

export default function setupTransformers(roots: string[]): Promise<TransformersSetupReturn> {
  const existing = cache.get(roots)
  if (existing)
    return existing

  const promise = (async () => {
    const returns = await loadSetups<TransformersSetup>(roots, 'transformers.ts', [])
    const result: TransformersSetupReturn = {
      pre: [],
      preCodeblock: [],
      postCodeblock: [],
      post: [],
      codeblocks: [],
      markdown: [],
      shiki: [],
    }
    for (const r of [...returns].reverse()) {
      if (r.pre)
        result.pre.push(...r.pre)
      if (r.preCodeblock)
        result.preCodeblock.push(...r.preCodeblock)
    }
    for (const r of returns) {
      if (r.postCodeblock)
        result.postCodeblock.push(...r.postCodeblock)
      if (r.post)
        result.post.push(...r.post)
      if (r.codeblocks)
        result.codeblocks.push(...r.codeblocks)
      if (r.markdown)
        result.markdown!.push(...r.markdown)
      if (r.shiki)
        result.shiki!.push(...r.shiki)
    }
    return result
  })()

  cache.set(roots, promise)
  return promise
}
