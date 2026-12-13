import type { ResolvedSlidevOptions } from '@slidev/types'
import type { ShikiTransformer } from 'shiki'
import { isTruthy } from '@antfu/utils'
import { fromAsyncCodeToHtml } from '@shikijs/markdown-it/async'

const RE_TWOSLASH = /\btwoslash\b/

export default async function MarkdownItShiki({ data: { config }, mode, utils: { shiki, shikiOptions } }: ResolvedSlidevOptions) {
  const twoslashEnabled = config.twoslash === true || config.twoslash === mode
  let twoslashTransformersPromise: Promise<ShikiTransformer[]> | undefined

  function getTwoslashTransformers() {
    twoslashTransformersPromise ??= (async () => {
      const [, , { transformerTwoslash }] = await Promise.all([
        // trigger shiki to load the langs
        shiki.codeToHast('', { lang: 'js', ...shikiOptions }),
        shiki.codeToHast('', { lang: 'ts', ...shikiOptions }),

        import('@shikijs/vitepress-twoslash'),
      ])
      return [
        transformerTwoslash({
          explicitTrigger: true,
          twoslashOptions: {
            compilerOptions: {
              ignoreDeprecations: '6.0',
            },
            handbookOptions: {
              noErrorValidation: true,
            },
          },
        }),
        transformerTwoslashConditional(),
      ]
    })()
    return twoslashTransformersPromise
  }

  const preTransformer: ShikiTransformer = {
    pre(pre) {
      this.addClassToHast(pre, 'slidev-code')
      delete pre.properties.tabindex
    },
  }

  const userTransformers = (shikiOptions.transformers || []).filter(isTruthy) as ShikiTransformer[]
  const baseTransformers = [...userTransformers, preTransformer]

  const codeToHtml: typeof shiki.codeToHtml = async (code, options) => {
    if (twoslashEnabled && typeof options.meta?.__raw === 'string' && RE_TWOSLASH.test(options.meta.__raw)) {
      const twoslashTransformers = await getTwoslashTransformers()
      return shiki.codeToHtml(code, {
        ...options,
        transformers: [
          ...userTransformers,
          ...twoslashTransformers,
          preTransformer,
          ...(options.transformers?.slice(baseTransformers.length) || []),
        ],
      })
    }
    return shiki.codeToHtml(code, options)
  }

  return fromAsyncCodeToHtml(codeToHtml, {
    ...shikiOptions,
    transformers: baseTransformers,
  })
}

// Fix #2202
function transformerTwoslashConditional(): ShikiTransformer {
  return {
    name: 'slidev:twoslash-conditional',
    code: function applyConditionalFlag(this: any, node) {
      if (node.tagName === 'v-menu') {
        if (node.properties[':shown'] === 'true')
          node.properties[':shown'] = '$nav.currentPage === $page'
      }
      else {
        for (const child of node.children) {
          if (child.type === 'element')
            applyConditionalFlag(child)
        }
      }
    },
  }
}
