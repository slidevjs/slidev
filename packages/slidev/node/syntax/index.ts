import type { CodeblockTransformer, MarkdownItPluginSetup, ResolvedSlidevOptions, ShikiTransformersHook } from '@slidev/types'
import type MagicString from 'magic-string'
import type MarkdownExit from 'markdown-exit'
import { taskLists as MarkdownItTaskList } from '@hedgedoc/markdown-it-plugins'
// @ts-expect-error missing types
import MarkdownItFootnote from 'markdown-it-footnote'
import MarkdownItGitHubAlerts from 'markdown-it-github-alerts'
import { MarkdownItCodeblocks } from './codeblock'
import MarkdownItVDrag from './drag'
import MarkdownItEscapeInlineCode from './escape-code'
import MarkdownItLink from './link'
import MarkdownItStyleScoped from './scoped'
import MarkdownItShiki from './shiki'
import MarkdownItSlotSugar from './slot-sugar'
import MarkdownItSnippet from './snippet'

const COMARK_PACKAGE = '@comark/markdown-it'
const RE_TASK_LIST_MARKER = /^ *\[[\sx]\] /i
const RE_FOOTNOTE_REF = /^\[\^([^\]\n ]+)\]/

async function importComark(options: ResolvedSlidevOptions) {
  const mod = options.utils?.importOptionalDependency
    ? await options.utils.importOptionalDependency<{ default?: any }>(COMARK_PACKAGE)
    : await import(COMARK_PACKAGE).catch(() => undefined)
  return mod?.default ?? mod
}

async function resolveComarkPlugin(options: ResolvedSlidevOptions) {
  let plugin = await importComark(options)
  if (plugin)
    return plugin

  const purpose = options.data.config.comark
    ? 'Comark syntax ("comark: true")'
    : 'MDC syntax ("mdc: true")'
  const installed = await options.utils?.requestOptionalDependency?.(COMARK_PACKAGE, purpose)
  if (installed === false && options.mode === 'dev')
    return undefined

  plugin = await importComark(options)
  if (!plugin)
    throw new Error(`[slidev] Failed to load "${COMARK_PACKAGE}", which is required by ${purpose}.`)

  return plugin
}

export async function useMarkdownItPlugins(
  md: MarkdownExit,
  options: ResolvedSlidevOptions,
  markdownTransformMap: Map<string, MagicString>,
  codeblockTransformers: (CodeblockTransformer | false)[],
  markdownPlugins: (MarkdownItPluginSetup | false)[] = [],
  shikiHooks: (ShikiTransformersHook | false)[] = [],
) {
  const { data: { config } } = options

  md.use(MarkdownItSnippet, options)
  md.use(await MarkdownItShiki(options, shikiHooks))
  md.use(MarkdownItCodeblocks, options, codeblockTransformers)

  md.use(MarkdownItLink)
  md.use(MarkdownItEscapeInlineCode)
  md.use(MarkdownItFootnote)
  md.use(MarkdownItTaskList, { enabled: true, lineNumber: true, label: true })
  for (const plugin of markdownPlugins) {
    if (plugin)
      await plugin(md, options, { target: 'slide' })
  }
  md.use(MarkdownItVDrag, markdownTransformMap)
  md.use(MarkdownItSlotSugar)
  const MarkdownItComark = (config.comark || config.mdc)
    ? await resolveComarkPlugin(options)
    : undefined
  if (MarkdownItComark) {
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
    // Comark's inline span runs before markdown-it-footnote's `footnote_ref` and would
    // capture `[^label]` as `<span>^label</span>`, so handle references to defined
    // footnotes first, mirroring `footnote_ref`.
    md.inline.ruler.before('mdc_inline_span', 'slidev_footnote_ref_mdc_guard', (state, silent) => {
      const refs = state.env.footnotes?.refs
      if (!refs || state.src.charCodeAt(state.pos) !== 0x5B /* [ */)
        return false
      const match = RE_FOOTNOTE_REF.exec(state.src.slice(state.pos, state.posMax))
      if (!match || refs[`:${match[1]}`] === undefined)
        return false
      if (!silent) {
        const label = match[1]
        const list = state.env.footnotes.list ??= []
        if (refs[`:${label}`] < 0) {
          refs[`:${label}`] = list.length
          list.push({ label, count: 0 })
        }
        const id = refs[`:${label}`]
        const token = state.push('footnote_ref', '', 0)
        token.meta = { id, subId: list[id].count++, label }
      }
      state.pos += match[0].length
      return true
    })
  }
  md.use(MarkdownItStyleScoped)
  md.use(MarkdownItGitHubAlerts as any)
}
