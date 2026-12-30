import type { SlideInfo } from '@slidev/types'
import { toKeyedTokens } from '@shikijs/magic-move/core'
import { defineCodeblockTransformer } from '@slidev/types'
import lz from 'lz-string'
import MarkdownExit from 'markdown-exit'
import { getSnippetRoots, resolveSnippetImport } from '../snippet'
import { normalizeRangeStr, quoteAttribute, RE_CODE_TITLE } from '../utils'

const RE_MAGIC_MOVE_INFO = new RegExp([
  /^(?:md|markdown) magic-move\s*/.source,
  `(?:${RE_CODE_TITLE.source})?`,
  /\s*(\{[^}]*\})?/.source,
].join(''))
const RE_STEP_INFO = new RegExp([
  /^([\w'#+-]+)?[ \w\t'-]*/.source,
  `(?:${RE_CODE_TITLE.source})?`,
  /[ \t]*(?:\{([\w*,| \t-]+)\})?[ \t]*(\{[^}]*\})?/.source,
].join(''))
const RE_INNER_CODE_FENCE = /^```/
const RE_LINES_TRUE = /\blines: *true\b/
const RE_LINES_FALSE = /\blines: *false\b/

// Finds the steps like Markdown does, so that no code block is left out
const stepsMarkdown = MarkdownExit()

function parseLineNumbersOption(options: string) {
  return RE_LINES_TRUE.test(options)
    ? true
    : RE_LINES_FALSE.test(options)
      ? false
      : undefined
}

function resolveMagicMoveSnippetImports(code: string, userRoot: string, slide: SlideInfo, allowedRoots: string[], watchFiles: Record<string, Set<number>>) {
  let inCodeBlock = false

  return code.split(/\r?\n/).map((line) => {
    if (RE_INNER_CODE_FENCE.test(line)) {
      inCodeBlock = !inCodeBlock
      return line
    }

    if (inCodeBlock)
      return line

    const snippet = resolveSnippetImport(line, userRoot, slide, allowedRoots)
    if (!snippet)
      return line

    watchFiles[snippet.src] ??= new Set()
    watchFiles[snippet.src].add(slide.index)

    const info = `${snippet.lang} ${snippet.meta}`.trim()
    const content = snippet.content.endsWith('\n')
      ? snippet.content
      : `${snippet.content}\n`
    return `\`\`\`${info}\n${content}\`\`\``
  }).join('\n')
}

export default defineCodeblockTransformer(async ({ info, fence, code, slide, options: { userRoot, userWorkspaceRoot, roots, data: { config, watchFiles }, utils: { shikiOptions, shiki } } }) => {
  if (fence !== 4)
    return
  const match = info.match(RE_MAGIC_MOVE_INFO)
  if (!match)
    return
  const [, title = '', options = '{}'] = match
  const defaultLineNumbers = parseLineNumbersOption(options) ?? config.lineNumbers
  const resolvedCode = slide
    ? resolveMagicMoveSnippetImports(code, userRoot, slide, getSnippetRoots({ userRoot, userWorkspaceRoot, roots }), watchFiles)
    : code
  const blocks = stepsMarkdown.parse(resolvedCode).filter(token => token.type === 'fence')
  if (!blocks.length)
    throw new Error('Magic Move block must contain at least one code block')

  const infos = blocks.map(block => block.info.trim().match(RE_STEP_INFO)!)
  const ranges = infos.map(i => normalizeRangeStr(i[3]))
  const steps = await Promise.all(blocks.map(async (block, idx) => {
    const lang = infos[idx][1]
    const lineNumbers = parseLineNumbersOption(infos[idx][4]) ?? defaultLineNumbers
    const code = block.content.trimEnd()
    const options = {
      ...shikiOptions,
      lang,
    }
    const { tokens, bg, fg, rootStyle, themeName } = await shiki.codeToTokens(code, options)
    return {
      ...toKeyedTokens(code, tokens, JSON.stringify([
        lang,
        'themes' in options
          ? options.themes
          : options.theme,
      ]), lineNumbers),
      bg,
      fg,
      rootStyle,
      themeName,
      lang,
    }
  }))
  const compressed = lz.compressToBase64(JSON.stringify(steps))
  return `<ShikiMagicMove v-bind="${options.replaceAll('"', '&quot;')}" steps-lz="${compressed}" title=${quoteAttribute(title)} :step-ranges='${JSON.stringify(ranges)}' />`
})
