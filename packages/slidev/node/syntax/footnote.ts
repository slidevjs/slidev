import type MarkdownExit from 'markdown-exit'

const RE_OPEN_TAG = /^<([a-z][\w-]*)\b((?:"[^"]*"|'[^']*'|[^'">])*)>/i
const RE_CLOSE_TAG = /^<\/([a-z][\w-]*)\s*>/i
const RE_HTML_TAG = /<(\/)?([a-z][\w-]*)\b((?:"[^"]*"|'[^']*'|[^'">])*)>/gi
const RE_SELF_CLOSING = /\/>\s*$/
const RE_VOID_TAG = /^(?:area|base|br|col|embed|hr|img|input|link|meta|param|source|track|wbr)$/i
const RE_ATTR = /([\w.:@-]+)(?:\s*=\s*("[^"]*"|'[^']*'|[^\s"'=<>`]+))?/g
const RE_CLICK_DIRECTIVE_NAME = /^v-click(?:-hide)?(?:\.[\w-]+)*$/
const RE_ABSOLUTE_CLICK_VALUE = /^(?:\d+|'\d+'|"\d+"|\[\s*(?:\d+|'\d+'|"\d+")\s*,\s*(?:\d+|'\d+'|"\d+")\s*\])$/

interface HtmlFrame {
  tag: string
  openTokenIdx: number
  isSoleOpenTag: boolean
  isBareDiv: boolean
  hasClickDirective: boolean
  clickAttr?: string
  footnoteLabels: string[]
  hasOtherContent: boolean
}

function isAbsoluteClickValue(rawValue: string | undefined) {
  if (!rawValue)
    return false
  const unwrapped = (
    (rawValue.startsWith('"') && rawValue.endsWith('"'))
    || (rawValue.startsWith('\'') && rawValue.endsWith('\''))
  )
    ? rawValue.slice(1, -1)
    : rawValue
  return RE_ABSOLUTE_CLICK_VALUE.test(unwrapped.trim())
}

function parseWrapperAttrs(tag: string, rawAttrs: string) {
  let hasClickDirective = false
  let clickAttr: string | undefined
  let attrCount = 0
  for (const match of rawAttrs.matchAll(RE_ATTR)) {
    attrCount++
    if (!hasClickDirective && RE_CLICK_DIRECTIVE_NAME.test(match[1])) {
      hasClickDirective = true
      if (isAbsoluteClickValue(match[2]))
        clickAttr = match[0]
    }
  }
  return {
    hasClickDirective,
    clickAttr,
    isBareDiv: tag === 'div' && attrCount === 1 && Boolean(clickAttr),
  }
}

function isVoidOrSelfClosing(tag: string, rawAttrs: string) {
  return RE_VOID_TAG.test(tag) || RE_SELF_CLOSING.test(`${rawAttrs}>`)
}

function markOuterFramesDirty(stack: HtmlFrame[]) {
  for (const frame of stack)
    frame.hasOtherContent = true
}

/**
 * Forward explicit absolute `v-click` / `v-click-hide` directives (e.g.
 * `v-click="1"`, `v-click="[1, 3]"`) from HTML wrappers around footnote
 * definitions (with CommonMark blank lines, e.g.
 * `<div v-click="1">\n\n[^1]: ...\n\n</div>`) onto the hoisted
 * `<li class="footnote-item">` emitted by `markdown-it-footnote`.
 *
 * Bare `v-click` and relative `+N`/`-N` values are intentionally ignored so
 * hoisted footnotes do not duplicate click increments or alter mount ordering.
 * Only bare `<div>` wrappers with no extra attributes are unwrapped when they
 * contain nothing other than footnote definitions.
 * See https://github.com/slidevjs/slidev/issues/2641
 */
export default function MarkdownItFootnoteVClick(md: MarkdownExit) {
  md.core.ruler.before('footnote_tail', 'slidev_footnote_vclick_collect', (state) => {
    if (!state.env.footnotes)
      return

    const stack: HtmlFrame[] = []
    const tokensToRemove = new Set<number>()
    const footnoteVClicks = new Map<string, string>()
    let inFootnoteRef = false

    const applyFrame = (frame: HtmlFrame, closeTokenIdx: number, isSoleCloseTag: boolean) => {
      if (!frame.clickAttr || frame.footnoteLabels.length === 0)
        return false

      const shouldUnwrap = frame.isBareDiv && !frame.hasOtherContent && frame.isSoleOpenTag && isSoleCloseTag
      if (shouldUnwrap) {
        tokensToRemove.add(frame.openTokenIdx)
        tokensToRemove.add(closeTokenIdx)
      }

      for (const label of frame.footnoteLabels) {
        if (!footnoteVClicks.has(label))
          footnoteVClicks.set(label, frame.clickAttr)
      }
      return shouldUnwrap
    }

    const { tokens } = state
    for (let i = 0; i < tokens.length; i++) {
      const token = tokens[i]

      if (token.type === 'footnote_reference_open') {
        inFootnoteRef = true
        const label = token.meta?.label as string | undefined
        if (label) {
          for (let j = stack.length - 1; j >= 0; j--) {
            if (stack[j].hasClickDirective) {
              if (stack[j].clickAttr)
                stack[j].footnoteLabels.push(label)
              break
            }
          }
        }
        continue
      }

      if (token.type === 'footnote_reference_close') {
        inFootnoteRef = false
        continue
      }

      if (inFootnoteRef)
        continue

      if (token.type === 'html_block') {
        const trimmed = token.content.trim()
        const soleOpen = RE_OPEN_TAG.exec(trimmed)
        if (soleOpen && soleOpen[0].length === trimmed.length) {
          const tag = soleOpen[1].toLowerCase()
          const rawAttrs = soleOpen[2] ?? ''
          if (isVoidOrSelfClosing(tag, rawAttrs)) {
            markOuterFramesDirty(stack)
          }
          else {
            stack.push({
              tag,
              openTokenIdx: i,
              isSoleOpenTag: true,
              ...parseWrapperAttrs(tag, rawAttrs),
              footnoteLabels: [],
              hasOtherContent: false,
            })
          }
          continue
        }

        const soleClose = RE_CLOSE_TAG.exec(trimmed)
        if (soleClose && soleClose[0].length === trimmed.length) {
          const tag = soleClose[1].toLowerCase()
          const matchIdx = stack.findLastIndex(frame => frame.tag === tag)
          if (matchIdx !== -1) {
            const [frame] = stack.splice(matchIdx, 1)
            if (stack.length > matchIdx)
              frame.hasOtherContent = true
            const unwrapped = applyFrame(frame, i, matchIdx === stack.length)
            if (!unwrapped)
              markOuterFramesDirty(stack.slice(0, matchIdx))
          }
          else {
            markOuterFramesDirty(stack)
          }
          continue
        }

        markOuterFramesDirty(stack)
        for (const tagMatch of trimmed.matchAll(RE_HTML_TAG)) {
          const isClosing = Boolean(tagMatch[1])
          const tag = tagMatch[2].toLowerCase()
          const rawAttrs = tagMatch[3] ?? ''
          if (isClosing) {
            const matchIdx = stack.findLastIndex(frame => frame.tag === tag)
            if (matchIdx !== -1) {
              const [frame] = stack.splice(matchIdx, 1)
              frame.hasOtherContent = true
              applyFrame(frame, i, false)
            }
          }
          else if (!isVoidOrSelfClosing(tag, rawAttrs)) {
            stack.push({
              tag,
              openTokenIdx: i,
              isSoleOpenTag: false,
              ...parseWrapperAttrs(tag, rawAttrs),
              footnoteLabels: [],
              hasOtherContent: true,
            })
          }
        }
        continue
      }

      markOuterFramesDirty(stack)
    }

    if (footnoteVClicks.size > 0)
      state.env.footnoteVClicks = footnoteVClicks

    if (tokensToRemove.size > 0)
      state.tokens = tokens.filter((_, idx) => !tokensToRemove.has(idx))
  })

  const footnoteOpen = md.renderer.rules.footnote_open
  if (footnoteOpen) {
    md.renderer.rules.footnote_open = (tokens, idx, options, env, slf) => {
      const label = tokens[idx].meta?.label as string | undefined
      const vclickAttr = label
        ? (env.footnoteVClicks as Map<string, string> | undefined)?.get(label)
        : undefined
      const rendered = footnoteOpen(tokens, idx, options, env, slf)
      if (!vclickAttr)
        return rendered
      const attach = (html: string) => html.replace(/>$/, ` ${vclickAttr}>`)
      return typeof rendered === 'string'
        ? attach(rendered)
        : rendered.then(attach)
    }
  }
}
