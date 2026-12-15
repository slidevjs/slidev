import type { ResolvedSlidevOptions, ShikiTransformersHook } from '@slidev/types'
import type { ShikiTransformer } from 'shiki'
import { isTruthy } from '@antfu/utils'
import { fromAsyncCodeToHtml } from '@shikijs/markdown-it/async'

export default async function MarkdownItShiki(
  options: ResolvedSlidevOptions,
  extraShikiHooks: (ShikiTransformersHook | false)[] = [],
) {
  const { utils: { shiki, shikiOptions } } = options
  const hooks = extraShikiHooks.filter((h): h is ShikiTransformersHook => Boolean(h))

  const preTransformer: ShikiTransformer = {
    pre(pre) {
      this.addClassToHast(pre, 'slidev-code')
      delete pre.properties.tabindex
    },
  }

  const userTransformers = (shikiOptions.transformers || []).filter(isTruthy) as ShikiTransformer[]
  const baseTransformers = [...userTransformers, preTransformer]

  const codeToHtml: typeof shiki.codeToHtml = async (code, renderOptions) => {
    if (hooks.length) {
      const raw = typeof renderOptions.meta?.__raw === 'string'
        ? renderOptions.meta.__raw
        : undefined
      const dynamic: ShikiTransformer[] = []
      for (const hook of hooks) {
        const res = await hook(options, { raw })
        if (res?.length)
          dynamic.push(...res)
      }
      if (dynamic.length) {
        return shiki.codeToHtml(code, {
          ...renderOptions,
          transformers: [
            ...userTransformers,
            ...dynamic,
            preTransformer,
            ...(renderOptions.transformers?.slice(baseTransformers.length) || []),
          ],
        })
      }
    }
    return shiki.codeToHtml(code, renderOptions)
  }

  return fromAsyncCodeToHtml(codeToHtml, {
    ...shikiOptions,
    transformers: baseTransformers,
  })
}
