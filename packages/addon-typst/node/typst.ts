import type { TypstOptions } from '@slidev/types'
import type { MarkdownExit, RuleBlock, Token } from 'markdown-exit'

export interface TypstCompilerLike {
  tryHtml: (request: {
    mainFileContent: string
    inputs?: Record<string, string>
  }) => {
    result?: {
      html: () => string
      body: () => string
    } | null
    hasError: () => boolean
    takeError: () => {
      shortDiagnostics?: Array<{ message?: string }>
    } | null | undefined
  }
}

export const TYPST_MATHML_ELEMENTS = [
  'annotation',
  'math',
  'menclose',
  'mfrac',
  'mglyph',
  'mi',
  'mlabeledtr',
  'mn',
  'mo',
  'mover',
  'mpadded',
  'mphantom',
  'mroot',
  'mrow',
  'mspace',
  'msqrt',
  'mstyle',
  'msub',
  'msubsup',
  'msup',
  'mtable',
  'mtd',
  'mtext',
  'mtr',
  'munder',
  'munderover',
  'semantics',
]

const RE_TYPST_BLOCK_INFO = /^\{(\s*(?:all|none|hide|\*|\d+(?:-\d*)?)(?:\s*[,;|]\s*(?:all|none|hide|\*|\d+(?:-\d*)?))*\s*)\}(?:\s*(\{[^}]*\}))?$/
const RE_MATH_ELEMENT = /<math\b[^>]*>[\s\S]*?<\/math>/
const RE_SVG_ELEMENT = /<svg\b[^>]*>[\s\S]*?<\/svg>/
const RE_STYLE_ELEMENT = /<style>([\s\S]*?)<\/style>/
const RE_VAR_CALL = /var\((--)?([\w-]+)\)/g
const MAGIC_HUE = '-45.841deg'
const RE_MAGIC_HSL = /"hsl\(-45\.841deg [\d.]+% ([\d.]+)%\)"/g
const SENTINEL_HEX = '#010203'
const RE_SENTINEL_HEX = /#010203\b/g

// On Typst <0.15 (e.g. typst-ts-node-compiler 0.7.x), HTML export drops raw math
// unless wrapped in `html.frame(...)`. Adapted from shigma/slidev-addon-typst.
const DEFAULT_SVG_MATH_PRELUDE = `#show math.equation: it => context {
  if target() == "html" {
    show: if it.block { it => it } else { box }
    html.frame(it)
  } else {
    it
  }
}`

const compilerProbeCache = new WeakMap<TypstCompilerLike, { mathML: boolean, css: string }>()

function probeCompiler(compiler: TypstCompilerLike) {
  const cached = compilerProbeCache.get(compiler)
  if (cached)
    return cached

  let probe = { mathML: false, css: '' }
  try {
    const result = compiler.tryHtml({ mainFileContent: '$x$' })
    if (!result.hasError() && result.result) {
      const mathML = RE_MATH_ELEMENT.test(result.result.body())
      probe = {
        mathML,
        css: mathML
          ? (result.result.html().match(RE_STYLE_ELEMENT)?.[1] ?? '')
          : '',
      }
    }
  }
  catch {}

  compilerProbeCache.set(compiler, probe)
  return probe
}

function normalizeRangeStr(rangeStr = '') {
  return !rangeStr.trim()
    ? []
    : rangeStr.trim().split(/\|/g).map(i => i.trim())
}

/**
 * Escape `{{` to prevent Vue from interpreting it as template interpolation (#99, #1316).
 */
function escapeVueInCode(html: string): string {
  return html.replace(/\{\{/g, '&lbrace;&lbrace;')
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function formatDiagnostics(diagnostics: Array<{ message?: string }> | undefined): string {
  if (!diagnostics?.length)
    return 'unknown error'
  return diagnostics.map(d => d.message ?? String(d)).join('\n  ')
}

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

  if (prevChar === 0x20 || prevChar === 0x09 || (nextChar >= 0x30 && nextChar <= 0x39))
    can_close = false

  if (nextChar === 0x20 || nextChar === 0x09)
    can_open = false

  return { can_open, can_close }
}

// A `$` inside a Vue interpolation such as `{{$page}}` is part of the
// expression, not an inline math delimiter (#2896).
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

  const start = state.pos + 1
  match = start
  // eslint-disable-next-line no-cond-assign
  while ((match = state.src.indexOf('$', match)) !== -1) {
    pos = match - 1
    while (state.src[pos] === '\\') pos -= 1

    if (((match - pos) % 2) === 1 && !isInsideVueInterpolation(state.src, match))
      break
    match += 1
  }

  if (match === -1) {
    if (!silent)
      state.pending += '$'
    state.pos = start
    return true
  }

  if (match - start === 0) {
    if (!silent)
      state.pending += '$$'
    state.pos = start + 1
    return true
  }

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

    if (pos < max && state.tShift[next] < state.blkIndent)
      break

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
    const isBlockInfo = !firstLine || RE_TYPST_BLOCK_INFO.test(firstLine)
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

/**
 * Probe whether the installed Typst compiler supports native MathML output in
 * HTML export (Typst >=0.15 / `@myriaddreamin/typst-ts-node-compiler >=0.8.0`).
 */
export function detectMathMLSupport(compiler: TypstCompilerLike): boolean {
  return probeCompiler(compiler).mathML
}

export function resolveTypstMathCss(compiler: TypstCompilerLike, mathFonts: string[] = []): string {
  const { css } = probeCompiler(compiler)
  if (!mathFonts.length)
    return css
  const fontRule = `.slidev-layout math { font-family: ${mathFonts.join(', ')}; }`
  return css
    ? `${css}\n${fontRule}`
    : fontRule
}

/**
 * Rewrite CSS `var(name)` / `var(--name)` placeholders inside Typst source into
 * unique sentinel HSL colors before compilation, and restore them to
 * `"var(--name)"` in the compiled HTML/SVG output (adapted from
 * `shigma/slidev-addon-typst`).
 */
function preprocessCssVars(code: string): { code: string, colorNames: string[] } {
  const colorNames: string[] = []
  const rewritten = code.replace(RE_VAR_CALL, (_match, _dashes, name: string) => {
    let idx = colorNames.indexOf(name)
    if (idx === -1) {
      colorNames.push(name)
      idx = colorNames.length - 1
    }
    return `color.hsl(${MAGIC_HUE}, 0%, ${idx + 1}%)`
  })
  return { code: rewritten, colorNames }
}

function restoreCssVars(html: string, colorNames: string[]): string {
  if (!colorNames.length)
    return html
  return html.replace(RE_MAGIC_HSL, (match, num: string) => {
    const name = colorNames[Math.round(Number(num)) - 1]
    return name
      ? `"var(--${name})"`
      : match
  })
}

function renderErrorPlaceholder(content: string, kind: 'math' | 'block', detail: string): string {
  console.warn(`[slidev] Failed to render Typst ${kind}: ${content}\n  ${detail}`)
  const escaped = escapeVueInCode(escapeHtml(content))
  return `<span class="slidev-typst-math-error" title="Typst ${kind} error: ${escaped}">${escaped}</span>`
}

/**
 * Render a single Typst math expression (`$...$` or `$$...$$`) to native MathML
 * (Typst >=0.15) or `currentColor`-inherited inline SVG (`#html.frame`).
 */
export function renderTypstMath(
  compiler: TypstCompilerLike,
  content: string,
  displayMode: boolean,
  options: TypstOptions = {},
): string {
  const format = options.mathFormat ?? (detectMathMLSupport(compiler)
    ? 'mathml'
    : 'svg')
  const prelude = options.prelude?.trim()
    ? `${options.prelude.trim()}\n`
    : ''
  const equation = displayMode
    ? `$ ${content} $`
    : `$${content}$`

  const source = format === 'mathml'
    ? `${prelude}${equation}`
    : `${prelude}#set text(fill: rgb("${SENTINEL_HEX}"))\n#html.frame(${equation})`

  const result = compiler.tryHtml({
    mainFileContent: source,
    inputs: options.inputs,
  })

  if (result.hasError() || !result.result) {
    const error = result.takeError()
    const detail = formatDiagnostics(error?.shortDiagnostics)
    return renderErrorPlaceholder(content, 'math', detail)
  }

  const body = result.result.body()
  if (format === 'mathml') {
    const fragment = body.match(RE_MATH_ELEMENT)?.[0]
    if (fragment)
      return escapeVueInCode(fragment)
  }

  const svg = body.match(RE_SVG_ELEMENT)?.[0]
  if (svg) {
    const themedSvg = escapeVueInCode(svg.replace(RE_SENTINEL_HEX, 'currentColor'))
    return displayMode
      ? `<div class="slidev-typst-math-svg-block">${themedSvg}</div>`
      : `<span class="slidev-typst-math-svg">${themedSvg}</span>`
  }

  return renderErrorPlaceholder(content, 'math', 'Typst returned empty math output')
}

/**
 * Render a fenced ```` ```typst ```` code block to HTML/SVG, supporting
 * `prelude`, `inputs`, and `var(...)` CSS variable substitution.
 */
export function renderTypstCodeblock(
  compiler: TypstCompilerLike,
  code: string,
  options: TypstOptions = {},
): string {
  const { code: preprocessed, colorNames } = preprocessCssVars(code)
  const parts: string[] = []
  if (!detectMathMLSupport(compiler))
    parts.push(DEFAULT_SVG_MATH_PRELUDE)
  if (options.prelude?.trim())
    parts.push(options.prelude.trim())
  parts.push(preprocessed)

  const result = compiler.tryHtml({
    mainFileContent: parts.join('\n'),
    inputs: options.inputs,
  })

  if (result.hasError() || !result.result) {
    const error = result.takeError()
    const detail = formatDiagnostics(error?.shortDiagnostics)
    return renderErrorPlaceholder(code.trim(), 'block', detail)
  }

  const html = restoreCssVars(result.result.body().trim(), colorNames)
  return `<div class="slidev-typst-doc">${escapeVueInCode(html)}</div>`
}

export default function MarkdownItTypstMath(
  md: MarkdownExit,
  compiler: TypstCompilerLike,
  options: TypstOptions = {},
) {
  const inlineRenderer = (tokens: Token[], idx: number) => {
    return renderTypstMath(compiler, tokens[idx].content, false, options)
  }

  const blockRenderer = (tokens: Token[], idx: number) => {
    const token = tokens[idx]
    const [, rangeStr, optionsProp] = RE_TYPST_BLOCK_INFO.exec(token.info ?? '') || []
    const ranges = normalizeRangeStr(rangeStr)
    const optionsAttr = optionsProp
      ? `v-bind="${optionsProp.replaceAll('"', '&quot;')}"`
      : ''
    const mathHtml = renderTypstMath(compiler, token.content, true, options)
    if (ranges.length > 0 || optionsAttr)
      return `<TypstBlockWrapper ${optionsAttr} :ranges='${JSON.stringify(ranges)}'>${mathHtml}</TypstBlockWrapper>\n`
    return `${mathHtml}\n`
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
