// Ported from https://github.com/waylonflinn/markdown-it-katex

/* Process inline math */
/*
Like markdown-it-simplemath, this is a stripped down, simplified version of:
https://github.com/runarberg/markdown-it-math

It differs in that it takes (a subset of) LaTeX as input and relies on KaTeX
for rendering output.
*/

import type { KatexOptions } from 'katex'
import type { MarkdownExit, RuleBlock, Token } from 'markdown-exit'
import katex from 'katex'

const RE_KATEX_BLOCK_INFO = /^\{(\s*(?:all|none|hide|\*|\d+(?:-\d*)?)(?:\s*[,;|]\s*(?:all|none|hide|\*|\d+(?:-\d*)?))*\s*)\}(?:\s*(\{[^}]*\}))?$/

function normalizeRangeStr(rangeStr = '') {
  return !rangeStr.trim()
    ? []
    : rangeStr.trim().split(/\|/g).map(i => i.trim())
}

/**
 * Escape `{{` in code block to prevent Vue interpret it, #99, #1316
 */
function escapeVueInCode(md: string) {
  return md.replace(/\{\{/g, '&lbrace;&lbrace;')
}

function defaultEscapeHtml(text: string) {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

export function renderKatexString(
  latex: string,
  displayMode: boolean,
  katexOptions: KatexOptions = {},
  escapeHtml = defaultEscapeHtml,
) {
  try {
    return escapeVueInCode(katex.renderToString(latex, { ...katexOptions, displayMode }))
  }
  catch (error) {
    if (katexOptions.throwOnError !== false)
      console.warn(error)
    return escapeVueInCode(escapeHtml(latex))
  }
}

export function renderKatexBlock(
  latex: string,
  info = '',
  katexOptions: KatexOptions = {},
  escapeHtml = defaultEscapeHtml,
) {
  const [, rangeStr, options] = RE_KATEX_BLOCK_INFO.exec(info.trim()) || []
  const ranges = normalizeRangeStr(rangeStr)
  const optionsProp = options
    ? `v-bind="${options.replaceAll('"', '&quot;')}"`
    : ''
  return `<KaTexBlockWrapper ${optionsProp} :ranges='${JSON.stringify(ranges)}'><p>${renderKatexString(latex, true, katexOptions, escapeHtml)}</p></KaTexBlockWrapper>\n`
}

// Test if potential opening or closing delimiter
// Assumes that there is a "$" at state.src[pos]
function isValidDelim(state: any, pos: number) {
  const max = state.posMax
  let can_open = true
  let can_close = true

  const prevChar = pos > 0
    ? state.src.charCodeAt(pos - 1)
    : -1
  const nextChar = pos + 1 <= max
    ? state.src.charCodeAt(pos + 1)
    : -1

  // Check non-whitespace conditions for opening and closing, and
  // check that closing delimeter isn't followed by a number
  if (prevChar === 0x20/* " " */ || prevChar === 0x09 ||/* \t */ (nextChar >= 0x30/* "0" */ && nextChar <= 0x39/* "9" */))
    can_close = false

  if (nextChar === 0x20/* " " */ || nextChar === 0x09/* \t */)
    can_open = false

  return {
    can_open,
    can_close,
  }
}

// A "$" inside a Vue interpolation such as {{$page}} is part of the expression,
// not an inline math delimiter. See https://github.com/slidevjs/slidev/issues/2896
function isInsideVueInterpolation(src: string, pos: number) {
  const open = src.lastIndexOf('{{', pos - 1)
  if (open === -1)
    return false
  const closeBefore = src.lastIndexOf('}}', pos - 1)
  if (closeBefore > open)
    return false
  const closeAfter = src.indexOf('}}', pos + 1)
  if (closeAfter === -1)
    return false
  // Only treat simple interpolations as Vue expressions. If the text between
  // the braces itself contains braces, it may be LaTeX grouping instead.
  const inner = src.slice(open + 2, closeAfter)
  return !inner.includes('{') && !inner.includes('}')
}

function math_inline(state: any, silent: boolean) {
  let match, token, res, pos

  if (state.src[state.pos] !== '$')
    return false

  if (isInsideVueInterpolation(state.src, state.pos)) {
    if (!silent)
      state.pending += '$'
    state.pos += 1
    return true
  }

  res = isValidDelim(state, state.pos)
  if (!res.can_open) {
    if (!silent)
      state.pending += '$'
    state.pos += 1
    return true
  }

  // First check for and bypass all properly escaped delimiters
  // This loop will assume that the first leading backtick can not
  // be the first character in state.src, which is known since
  // we have found an opening delimiter already.
  const start = state.pos + 1
  match = start
  // eslint-disable-next-line no-cond-assign
  while ((match = state.src.indexOf('$', match)) !== -1) {
    // Found potential $, look for escapes, pos will point to
    // first non escape when complete
    pos = match - 1
    while (state.src[pos] === '\\') pos -= 1

    // Even number of escapes, potential closing delimiter found
    if (((match - pos) % 2) === 1 && !isInsideVueInterpolation(state.src, match))
      break
    match += 1
  }

  // No closing delimter found.  Consume $ and continue.
  if (match === -1) {
    if (!silent)
      state.pending += '$'
    state.pos = start
    return true
  }

  // Check if we have empty content, ie: $$.  Do not parse.
  if (match - start === 0) {
    if (!silent)
      state.pending += '$$'
    state.pos = start + 1
    return true
  }

  // Check for valid closing delimiter
  res = isValidDelim(state, match)
  if (!res.can_close) {
    if (!silent)
      state.pending += '$'
    state.pos = start
    return true
  }

  if (!silent) {
    token = state.push('math_inline', 'math', 0)
    token.markup = '$'
    token.content = state.src.slice(start, match)
  }

  state.pos = match + 1
  return true
}

const math_block: RuleBlock = function (state, start, end, silent) {
  let firstLine
  let lastLine
  let next
  let lastPos
  let found = false
  let pos = state.bMarks[start] + state.tShift[start]
  let max = state.eMarks[start]

  if (pos + 2 > max)
    return false
  if (state.src.slice(pos, pos + 2) !== '$$')
    return false

  pos += 2
  firstLine = state.src.slice(pos, max).trim()

  if (silent)
    return true

  let singleLine = false
  if (firstLine.slice(-2) === '$$') {
    // Single line expression
    firstLine = firstLine.slice(0, -2).trim()
    found = true
    singleLine = true
  }

  for (next = start; !found;) {
    next++

    if (next >= end)
      break

    pos = state.bMarks[next] + state.tShift[next]
    max = state.eMarks[next]

    if (pos < max && state.tShift[next] < state.blkIndent) {
      // non-empty line with negative indent should stop the list:
      break
    }

    if (state.src.slice(pos, max).trim().slice(-2) === '$$') {
      lastPos = state.src.slice(0, max).lastIndexOf('$$')
      lastLine = state.src.slice(pos, lastPos)
      found = true
    }
  }

  state.line = next + 1

  const token = state.push('math_block', 'math', 0)
  token.block = true

  if (singleLine) {
    token.content = firstLine
  }
  else {
    const isBlockInfo = !firstLine || RE_KATEX_BLOCK_INFO.test(firstLine)
    token.info = isBlockInfo
      ? firstLine
      : ''
    token.content = (isBlockInfo
      ? ''
      : `${firstLine}\n`)
    + state.getLines(start + 1, next, state.tShift[start], true)
    + (lastLine && lastLine.trim()
      ? lastLine
      : '')
  }

  token.map = [start, state.line]
  token.markup = '$$'
  return true
}

export default function MarkdownItKatex(md: MarkdownExit, options: KatexOptions = {}) {
  const katexOptions = options ?? {}

  const inlineRenderer = function (tokens: any, idx: number) {
    return renderKatexString(tokens[idx].content, false, katexOptions, md.utils.escapeHtml)
  }

  const blockRenderer = function (tokens: Token[], idx: number) {
    const token = tokens[idx]
    return renderKatexBlock(token.content, token.info, katexOptions, md.utils.escapeHtml)
  }

  md.inline.ruler.after('escape', 'math_inline', math_inline)
  md.block.ruler.after('blockquote', 'math_block', math_block, {
    alt: [
      'paragraph',
      'reference',
      'blockquote',
      'list',
    ],
  })
  md.renderer.rules.math_inline = inlineRenderer
  md.renderer.rules.math_block = blockRenderer
}
