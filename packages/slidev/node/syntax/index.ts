import type { CodeblockTransformer, ResolvedSlidevOptions } from '@slidev/types'
import type MagicString from 'magic-string'
import type MarkdownExit from 'markdown-exit'
import MarkdownItComark from '@comark/markdown-it'
import { taskLists as MarkdownItTaskList } from '@hedgedoc/markdown-it-plugins'
// @ts-expect-error missing types
import MarkdownItFootnote from 'markdown-it-footnote'
import MarkdownItGitHubAlerts from 'markdown-it-github-alerts'
import { MarkdownItCodeblocks } from './codeblock'
import MarkdownItVDrag from './drag'
import MarkdownItEscapeInlineCode from './escape-code'
import MarkdownItKatex from './katex'
import MarkdownItLink from './link'
import MarkdownItStyleScoped from './scoped'
import MarkdownItShiki from './shiki'
import MarkdownItSlotSugar from './slot-sugar'
import MarkdownItSnippet from './snippet'

const RE_TASK_LIST_MARKER = /^ *\[[\sx]\] /i

export async function useMarkdownItPlugins(
  md: MarkdownExit,
  options: ResolvedSlidevOptions,
  markdownTransformMap: Map<string, MagicString>,
  codeblockTransformers: (CodeblockTransformer | false)[],
) {
  const { data: { features, config }, utils: { katexOptions } } = options

  md.use(MarkdownItSnippet, options)
  md.use(await MarkdownItShiki(options))
  md.use(MarkdownItCodeblocks, options, codeblockTransformers)

  md.use(MarkdownItLink)
  md.use(MarkdownItEscapeInlineCode)
  md.use(MarkdownItFootnote)
  md.use(MarkdownItTaskList, { enabled: true, lineNumber: true, label: true })
  if (features.katex)
    md.use(MarkdownItKatex, katexOptions)
  md.use(MarkdownItVDrag, markdownTransformMap)
  md.use(MarkdownItSlotSugar)
  if (config.comark || config.mdc) {
    md.use(MarkdownItComark)
    const taskListTokenLists = new WeakSet<object>()
    md.core.ruler.before('inline', 'slidev_task_list_mdc_guard', (state) => {
      const { tokens } = state
      for (let i = 2; i < tokens.length; i++) {
        if (
          tokens[i].type === 'inline'
          && tokens[i - 1].type === 'paragraph_open'
          && tokens[i - 2].type === 'list_item_open'
          && RE_TASK_LIST_MARKER.test(tokens[i].content)
        ) {
          taskListTokenLists.add(tokens[i].children ??= [])
        }
      }
    })
    md.inline.ruler.before('text', 'slidev_task_list_marker', (state, silent) => {
      if (state.pos !== 0 || !taskListTokenLists.has(state.tokens))
        return false
      const match = RE_TASK_LIST_MARKER.exec(state.src)
      if (!match)
        return false
      if (!silent)
        state.pending += match[0]
      state.pos += match[0].length
      return true
    })
  }
  md.use(MarkdownItStyleScoped)
  md.use(MarkdownItGitHubAlerts as any)
}
