import type { ResolvedSlidevOptions, SlideInfo } from '@slidev/types'
import type { MarkdownExit } from 'markdown-exit'
import fs from 'node:fs'
import { slash } from '@antfu/utils'
import { yellow } from 'ansis'
import path from 'pathe'
import { isPathInsideRoots } from '../utils'
import { regexSlideSourceId } from '../vite/common'

const RE_NEWLINE = /\r?\n/

function dedent(text: string): string {
  const lines = text.split('\n')

  const minIndentLength = lines.reduce((acc, line) => {
    for (let i = 0; i < line.length; i++) {
      if (line[i] !== ' ' && line[i] !== '\t')
        return Math.min(i, acc)
    }
    return acc
  }, Number.POSITIVE_INFINITY)

  if (minIndentLength < Number.POSITIVE_INFINITY)
    return lines.map(x => x.slice(minIndentLength)).join('\n')

  return text
}

/* eslint-disable regexp/no-super-linear-backtracking */
const markers = [
  {
    start: /^\s*\/\/\s*#?region\b\s*(.*?)\s*$/,
    end: /^\s*\/\/\s*#?endregion\b\s*(.*?)\s*$/,
  },
  {
    start: /^\s*<!--\s*#?region\b\s*(.*?)\s*-->/,
    end: /^\s*<!--\s*#?endregion\b\s*(.*?)\s*-->/,
  },
  {
    start: /^\s*\/\*\s*#region\b\s*(.*?)\s*\*\//,
    end: /^\s*\/\*\s*#endregion\b\s*(.*?)\s*\*\//,
  },
  {
    start: /^\s*#[rR]egion\b\s*(.*?)\s*$/,
    end: /^\s*#[eE]nd ?[rR]egion\b\s*(.*?)\s*$/,
  },
  {
    start: /^\s*#\s*#?region\b\s*(.*?)\s*$/,
    end: /^\s*#\s*#?endregion\b\s*(.*?)\s*$/,
  },
  {
    start: /^\s*(?:--|::|@?REM)\s*#region\b\s*(.*?)\s*$/,
    end: /^\s*(?:--|::|@?REM)\s*#endregion\b\s*(.*?)\s*$/,
  },
  {
    start: /^\s*#pragma\s+region\b\s*(.*?)\s*$/,
    end: /^\s*#pragma\s+endregion\b\s*(.*?)\s*$/,
  },
  {
    start: /^\s*\(\*\s*#region\b\s*(.*?)\s*\*\)/,
    end: /^\s*\(\*\s*#endregion\b\s*(.*?)\s*\*\)/,
  },
]
/* eslint-enable regexp/no-super-linear-backtracking */

function findRegion(lines: Array<string>, regionName: string) {
  let chosen: { re: (typeof markers)[number], start: number } | null = null
  // find the regex pair for a start marker that matches the given region name
  for (let i = 0; i < lines.length; i++) {
    for (const re of markers) {
      if (re.start.exec(lines[i])?.[1] === regionName) {
        chosen = { re, start: i + 1 }
        break
      }
    }
    if (chosen)
      break
  }
  if (!chosen)
    return null

  // scan the rest of the lines to find the matching end marker, handling nested markers
  const open = [regionName]
  for (let i = chosen.start; i < lines.length; i++) {
    const startRegion = chosen.re.start.exec(lines[i])?.[1]
    if (startRegion !== undefined) {
      open.push(startRegion)
      continue
    }
    const endRegion = chosen.re.end.exec(lines[i])?.[1]
    if (endRegion === undefined)
      continue
    let index = open.lastIndexOf(endRegion)
    // an end marker without a known name closes the innermost region
    if (endRegion === '' || (index === -1 && open.length > 1))
      index = open.length - 1
    if (index === 0) {
      return {
        ...chosen,
        end: i,
      }
    }
    // also drops inner regions that were never closed
    if (index > 0)
      open.splice(index)
  }

  return null
}

// eslint-disable-next-line regexp/no-super-linear-backtracking
export const RE_SNIPPET_IMPORT = /^<<<[ \t]*(\S.*?)(#[\p{L}\p{M}\p{N}_-]+)?[ \t]*(?:[ \t](\S+?))?[ \t]*(\{.*)?$/u

export function resolveSnippetImport(lineText: string, userRoot: string, slide: SlideInfo, allowedRoots: string[] = [userRoot]) {
  const match = lineText.trimStart().match(RE_SNIPPET_IMPORT)
  if (!match)
    return null

  let [, filepath = '', regionName = '', lang = '', meta = ''] = match
  const dir = path.dirname(slide.source.filepath)
  const src = slash(
    filepath.startsWith('@/')
      ? path.resolve(userRoot, filepath.slice(2))
      : path.resolve(dir, filepath),
  )

  lang = lang.trim() || path.extname(filepath).slice(1)
  meta = meta.trim()

  if (!isPathInsideRoots(src, allowedRoots)) {
    throw new Error(`Code snippet path escapes the project root: ${src}`)
  }

  const isAFile = fs.existsSync(src) && fs.statSync(src).isFile()
  if (!isAFile) {
    throw new Error(`Code snippet path not found: ${src}`)
  }

  let content = fs.readFileSync(src, 'utf8')

  if (regionName) {
    const lines = content.split(RE_NEWLINE)
    const region = findRegion(lines, regionName.slice(1))
    if (region) {
      content = dedent(
        lines
          .slice(region.start, region.end)
          .filter(l => !(region.re.start.test(l) || region.re.end.test(l)))
          .join('\n'),
      )
    }
  }

  return { content, filepath, lang, meta, src }
}

export function getSnippetRoots({ userRoot, userWorkspaceRoot, roots }: Pick<ResolvedSlidevOptions, 'userRoot' | 'userWorkspaceRoot' | 'roots'>) {
  return [
    ...new Set([
      userWorkspaceRoot,
      userRoot,
      ...(roots ?? []),
    ].filter(Boolean)),
  ]
}

export default function MarkdownItSnippet(md: MarkdownExit, options: ResolvedSlidevOptions) {
  const { userRoot, data } = options
  const allowedRoots = getSnippetRoots(options)

  md.block.ruler.before('fence', 'snippet_import', (state, startLine, _endLine, silent) => {
    const pos = state.bMarks[startLine] + state.tShift[startLine]
    const max = state.eMarks[startLine]

    const lineText = state.src.slice(pos, max)
    const match = lineText.match(RE_SNIPPET_IMPORT)

    if (!match)
      return false
    if (silent)
      return true

    const slideNo = state.env.id?.match(regexSlideSourceId)
    // Read `data` on every render: the dev server replaces `data.slides` and
    // `data.watchFiles` with fresh objects each time it reloads the slides.
    const slide = slideNo
      ? data.slides[slideNo[1] - 1]
      : null

    if (!slide) {
      console.warn(yellow(`[markdown-it-snippet] Snippet syntax is not supported in ${state.env.id || 'unknown source'}. Skipped.`))
      return false
    }

    const snippet = resolveSnippetImport(lineText, userRoot, slide, allowedRoots)
    if (!snippet)
      return false

    const { content, src, lang, meta } = snippet

    data.watchFiles[src] ??= new Set()
    data.watchFiles[src].add(slide.index)

    const token = state.push('fence', 'code', 0)
    token.info = `${lang} ${meta}`.trim()
    token.content = content.endsWith('\n')
      ? content
      : `${content}\n`
    token.map = [startLine, startLine + 1]
    token.meta = {
      snippet: {
        src,
        userRelativePath: slash(path.relative(userRoot, src)),
        disableWatch() {
          const watched = data.watchFiles[src]
          if (!watched)
            return
          watched.delete(slide.index)
          if (watched.size === 0)
            delete data.watchFiles[src]
        },
      },
    }

    state.line = startLine + 1
    return true
  }, {
    alt: [
      'paragraph',
      'reference',
      'blockquote',
      'list',
    ],
  })
}
