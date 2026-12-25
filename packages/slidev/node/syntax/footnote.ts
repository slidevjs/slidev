import type MarkdownExit from 'markdown-exit'

const RE_OPEN_TAG = /^<([a-z][\w-]*)\b((?:"[^"]*"|'[^']*'|[^'">])*)>/i
const RE_CLOSE_TAG = /^<\/([a-z][\w-]*)\s*>/i
const RE_HTML_TAG = /<(\/)?([a-z][\w-]*)\b((?:"[^"]*"|'[^']*'|[^'">])*)>/gi
const RE_SELF_CLOSING = /\/>\s*$/
const RE_VOID_TAG = /^(?:area|base|br|col|embed|hr|img|input|link|meta|param|source|track|wbr)$/i
const RE_ATTR = /([\w.:@-]+)(?:\s*=\s*("[^"]*"|'[^']*'|[^\s"'=<>`]+))?/g
const RE_CLICK_DIRECTIVE_NAME = /^v-click(?:-hide)?(?:\.[\w-]+)*$/

interface ClickDirective {
  name: string
  attr: string
  hasValue: boolean
}

interface HtmlFrame {
  tag: string
  openTokenIdx: number
  isSoleOpenTag: boolean
  click?: ClickDirective
  footnoteLabels: string[]
  hasOtherContent: boolean
}

function extractClickDirective(rawAttrs: string): ClickDirective | undefined {
  for (const match of rawAttrs.matchAll(RE_ATTR)) {
    const name = match[1]
    if (RE_CLICK_DIRECTIVE_NAME.test(name)) {
      return {
        name,
        attr: match[0],
        hasValue: match[2] !== undefined,
      }
    }
  }
}

function isVoidOrSelfClosing(tag: string, rawAttrs: string) {
  return RE_VOID_TAG.test(tag) || RE_SELF_CLOSING.test(`${rawAttrs}>`)
}

function markOuterFramesDirty(stack: HtmlFrame[]) {
  for (const frame of stack)
    frame.hasOtherContent = true
}

function findMatchingFrameIndex(stack: HtmlFrame[], tag: string) {
  for (let i = stack.length - 1; i >= 0; i--) {
    if (stack[i].tag === tag)
      return i
  }
  return -1
}

function attachClickAttr(html: string, vclickAttr: string | undefined) {
  return vclickAttr
    ? html.replace(/>$/, ` ${vclickAttr}>`)
    : html
}

/**
 * Forward `v-click` / `v-click-hide` directives from wrapper HTML elements
 * around footnote definitions (`<div v-click="1">\n\n[^1]: ...\n\n</div>`)
 * onto the hoisted `<li class="footnote-item">` emitted by `markdown-it-footnote`.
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
      const click = frame.click
      if (!click || frame.footnoteLabels.length === 0)
        return

      const isFootnoteOnly = !frame.hasOtherContent && frame.isSoleOpenTag && isSoleCloseTag
      if (!click.hasValue && !isFootnoteOnly)
        return

      if (isFootnoteOnly) {
        tokensToRemove.add(frame.openTokenIdx)
        tokensToRemove.add(closeTokenIdx)
      }

      const bareFollowupAttr = click.name.startsWith('v-click-hide')
        ? `v-after.hide${click.name.slice('v-click-hide'.length)}`
        : click.name.replace(/^v-click/, 'v-after')
      for (let i = 0; i < frame.footnoteLabels.length; i++) {
        const label = frame.footnoteLabels[i]
        if (footnoteVClicks.has(label))
          continue
        footnoteVClicks.set(
          label,
          !click.hasValue && i > 0
            ? bareFollowupAttr
            : click.attr,
        )
      }
    }

    const { tokens } = state
    for (let i = 0; i < tokens.length; i++) {
      const token = tokens[i]

      if (token.type === 'footnote_reference_open') {
        inFootnoteRef = true
        const label = token.meta?.label as string | undefined
        if (label) {
          for (let j = stack.length - 1; j >= 0; j--) {
            if (stack[j].click) {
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
              click: extractClickDirective(rawAttrs),
              footnoteLabels: [],
              hasOtherContent: false,
            })
          }
          continue
        }

        const soleClose = RE_CLOSE_TAG.exec(trimmed)
        if (soleClose && soleClose[0].length === trimmed.length) {
          const tag = soleClose[1].toLowerCase()
          const matchIdx = findMatchingFrameIndex(stack, tag)
          if (matchIdx !== -1) {
            const [frame] = stack.splice(matchIdx, 1)
            if (stack.length > matchIdx)
              frame.hasOtherContent = true
            applyFrame(frame, i, matchIdx === stack.length)
            if (frame.hasOtherContent || !frame.click || frame.footnoteLabels.length === 0)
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
            const matchIdx = findMatchingFrameIndex(stack, tag)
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
              click: extractClickDirective(rawAttrs),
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

  md.core.ruler.after('footnote_tail', 'slidev_footnote_vclick_apply', (state) => {
    const footnoteVClicks = state.env.footnoteVClicks as Map<string, string> | undefined
    if (!footnoteVClicks?.size)
      return

    for (const token of state.tokens) {
      if (token.type === 'footnote_open') {
        const label = token.meta?.label as string | undefined
        const vclickAttr = label
          ? footnoteVClicks.get(label)
          : undefined
        if (vclickAttr)
          token.meta.vclickAttr = vclickAttr
      }
    }
  })

  const footnoteOpen = md.renderer.rules.footnote_open
  if (footnoteOpen) {
    md.renderer.rules.footnote_open = (tokens, idx, options, env, slf) => {
      const vclickAttr = tokens[idx].meta?.vclickAttr as string | undefined
      const rendered = footnoteOpen(tokens, idx, options, env, slf)
      if (!vclickAttr)
        return rendered
      return typeof rendered === 'string'
        ? attachClickAttr(rendered, vclickAttr)
        : rendered.then(html => attachClickAttr(html, vclickAttr))
    }
  }
}
