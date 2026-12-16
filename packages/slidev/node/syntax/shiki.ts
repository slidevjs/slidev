import type { ResolvedSlidevOptions, ShikiTransformersHook } from '@slidev/types'
import type MarkdownExit from 'markdown-exit'
import type { ShikiTransformer } from 'shiki'
import { isTruthy } from '@antfu/utils'

const RE_UNKNOWN_LANG = /^Language `.*` (?:is not included in this bundle|not found)/

export default async function MarkdownItShiki(
  options: ResolvedSlidevOptions,
  extraShikiHooks: (ShikiTransformersHook | false)[] = [],
) {
  const { utils: { shiki, shikiOptions } } = options
  const hooks = extraShikiHooks.filter((h): h is ShikiTransformersHook => Boolean(h))

  const {
    parseMetaString,
    trimEndingNewline = true,
    defaultLanguage = 'text',
    fallbackLanguage = 'text',
    ...renderShikiOptions
  } = shikiOptions

  const preTransformer: ShikiTransformer = {
    pre(pre) {
      this.addClassToHast(pre, 'slidev-code')
      delete pre.properties.tabindex
    },
  }

  const userTransformers = (renderShikiOptions.transformers || []).filter(isTruthy) as ShikiTransformer[]

  return (md: MarkdownExit) => {
    md.options.highlight = async (code, lang, attrs = '') => {
      const resolvedLang = lang || defaultLanguage
      const meta = parseMetaString?.(attrs, code, resolvedLang) || {}

      const dynamic: ShikiTransformer[] = []
      for (const hook of hooks) {
        const res = await hook(options, { raw: attrs })
        if (res?.length)
          dynamic.push(...res)
      }

      const content = trimEndingNewline && code.endsWith('\n')
        ? code.slice(0, -1)
        : code

      const highlightWith = (targetLang: string) => {
        const blockClassTransformer: ShikiTransformer = {
          name: 'slidev:shiki-block-class',
          code(node) {
            node.properties.class = `language-${targetLang}`
          },
        }

        return shiki.codeToHtml(content, {
          ...renderShikiOptions,
          lang: targetLang,
          meta: {
            ...renderShikiOptions.meta,
            ...meta,
            __raw: attrs,
          },
          transformers: [
            blockClassTransformer,
            ...userTransformers,
            ...dynamic,
            preTransformer,
          ],
        })
      }

      try {
        return await highlightWith(resolvedLang)
      }
      catch (err) {
        if (
          fallbackLanguage
          && resolvedLang !== fallbackLanguage
          && err instanceof Error
          && RE_UNKNOWN_LANG.test(err.message)
        ) {
          return await highlightWith(fallbackLanguage)
        }
        throw err
      }
    }
  }
}
