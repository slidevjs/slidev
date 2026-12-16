import type { MarkdownItPluginSetup } from '@slidev/types'
import MarkdownItComark from '@comark/markdown-it'
import { defineTransformersSetup } from '@slidev/types'

const RE_TASK_LIST_MARKER = /^ *\[[\sx]\] /i
const RE_FOOTNOTE_REF = /^\[\^([^\]\n ]+)\]/

export const comarkMarkdownPlugin: MarkdownItPluginSetup = (md, _options, ctx) => {
  if (ctx.target !== 'slide')
    return

  md.use(MarkdownItComark)

  // Preserve markdown-it-task-lists markers (`- [x] ...`) from Comark's inline span rule (#2791).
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
  // footnotes first, mirroring `footnote_ref` (#2934).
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

export const setupTransformers = defineTransformersSetup(() => ({
  markdown: [comarkMarkdownPlugin],
}))
