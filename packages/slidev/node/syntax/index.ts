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

function extractInlineRule(md: MarkdownExit, name: string) {
  const before = md.inline.ruler.getRules('')
  md.inline.ruler.disable(name)
  const after = new Set(md.inline.ruler.getRules(''))
  md.inline.ruler.enable(name)
  return before.find(rule => !after.has(rule))
}

function isDefinedFootnoteRefAt(state: { src: string, posMax: number, env?: any }, pos: number) {
  const refs = state.env?.footnotes?.refs
  if (!refs)
    return false
  const { src, posMax } = state
  if (pos + 3 > posMax || src.charCodeAt(pos) !== 0x5B || src.charCodeAt(pos + 1) !== 0x5E)
    return false
  let end = pos + 2
  for (; end < posMax; end++) {
    const ch = src.charCodeAt(end)
    if (ch === 0x20 || ch === 0x0A)
      return false
    if (ch === 0x5D)
      break
  }
  if (end === pos + 2 || end >= posMax)
    return false
  // Explicit Comark inline props `{...}` (excluding Vue `{{...}}`) keep `[^note]{.custom}` as a Comark span.
  if (src.charCodeAt(end + 1) === 0x7B && src.charCodeAt(end + 2) !== 0x7B)
    return false
  const label = src.slice(pos + 2, end)
  return typeof refs[`:${label}`] !== 'undefined'
}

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
    const preComarkInlineRules = md.inline.ruler.getRules('')
    const footnoteRefRule = extractInlineRule(md, 'footnote_ref')
    const footnoteRefIdx = footnoteRefRule
      ? preComarkInlineRules.indexOf(footnoteRefRule)
      : -1
    const prevFootnoteAnchor = footnoteRefIdx > 0
      ? preComarkInlineRules[footnoteRefIdx - 1]
      : undefined
    const nextFootnoteAnchor = footnoteRefIdx >= 0
      ? preComarkInlineRules[footnoteRefIdx + 1]
      : undefined

    md.use(MarkdownItComark)
    const mdcInlineSpanRule = extractInlineRule(md, 'mdc_inline_span')

    const isFootnoteRefActive = () => {
      if (!footnoteRefRule)
        return false
      const activeRules = md.inline.ruler.getRules('')
      if (activeRules.includes(footnoteRefRule))
        return true
      // Preserve downstream `md.inline.ruler.at('footnote_ref', customFn)` replacements between neighbor rules.
      if (prevFootnoteAnchor && nextFootnoteAnchor) {
        const prevIdx = activeRules.indexOf(prevFootnoteAnchor)
        const nextIdx = activeRules.indexOf(nextFootnoteAnchor)
        if (prevIdx !== -1 && nextIdx === prevIdx + 2)
          return true
      }
      return false
    }

    // Keep `footnote_ref` after `link` so `[^note](url)` and `[^note][ref]` stay links,
    // while yielding defined `[^note]` references from `mdc_inline_span` down to `footnote_ref`.
    if (mdcInlineSpanRule && footnoteRefRule) {
      md.inline.ruler.at('mdc_inline_span', (state, silent) => {
        if (isFootnoteRefActive() && isDefinedFootnoteRefAt(state, state.pos))
          return false
        return mdcInlineSpanRule(state, silent)
      })
    }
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
