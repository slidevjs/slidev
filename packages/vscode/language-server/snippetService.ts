import type { LanguageServicePlugin } from '@volar/language-server'
import type { DocumentLink } from '@volar/language-server/node'
import { realpath, stat } from 'node:fs/promises'
import { slash } from '@antfu/utils'
import { isPathInsideRoots } from '@slidev/parser/fs'
import { dirname, resolve } from 'pathe'
import { URI } from 'vscode-uri'

const RE_NEWLINE = /\r?\n/
const RE_FENCE_OPEN = /^[ \t]*(`{3,}|~{3,})/
const RE_WINDOWS_DRIVE = /^[A-Z]:[\\/]/i
// Kept in sync with packages/slidev/node/syntax/snippet.ts
// eslint-disable-next-line regexp/no-super-linear-backtracking
const RE_SNIPPET_IMPORT = /^<<<[ \t]*(\S.*?)(#[\p{L}\p{M}\p{N}_-]+)?[ \t]*(?:[ \t](\S+?))?[ \t]*(\{.*)?$/u

function advanceHtmlCommentState(line: string, inComment: boolean) {
  let cursor = 0
  while (cursor < line.length) {
    if (!inComment) {
      const start = line.indexOf('<!--', cursor)
      if (start < 0)
        return false
      cursor = start + 4
    }
    const end = line.indexOf('-->', cursor)
    if (end < 0)
      return true
    inComment = false
    cursor = end + 3
  }
  return inComment
}

export function findSnippetImports(content: string) {
  const matches: Array<{ line: number, column: number, length: number, filepath: string }> = []
  const lines = content.split(RE_NEWLINE)
  let fenceChar = ''
  let fenceLen = 0
  let inHtmlComment = false

  for (let lineIndex = 0; lineIndex < lines.length; lineIndex++) {
    const line = lines[lineIndex]

    if (fenceChar) {
      const trimmed = line.trim()
      if (trimmed.length >= fenceLen && trimmed === fenceChar.repeat(trimmed.length)) {
        fenceChar = ''
        fenceLen = 0
      }
      continue
    }

    if (inHtmlComment) {
      inHtmlComment = advanceHtmlCommentState(line, true)
      continue
    }

    const fenceOpen = line.match(RE_FENCE_OPEN)
    if (fenceOpen && (fenceOpen[1][0] !== '`' || !line.slice(fenceOpen[0].length).includes('`'))) {
      fenceChar = fenceOpen[1][0]
      fenceLen = fenceOpen[1].length
      continue
    }

    const trimmed = line.trimStart()
    if (!trimmed.startsWith('<<<')) {
      inHtmlComment = advanceHtmlCommentState(line, false)
      continue
    }

    const match = trimmed.match(RE_SNIPPET_IMPORT)
    if (!match)
      continue

    const [, filepath, region = ''] = match
    const indent = line.length - trimmed.length
    matches.push({
      line: lineIndex,
      column: indent + match[0].indexOf(filepath, 3),
      length: filepath.length + region.length,
      filepath,
    })
  }

  return matches
}

export function resolveSnippetPath(filepath: string, userRoot: string, sourceFile: string) {
  return filepath.startsWith('@/')
    ? resolve(userRoot, filepath.slice(2))
    : resolve(dirname(sourceFile), filepath)
}

function normalizePathKey(p: string) {
  const normalized = slash(p)
  return RE_WINDOWS_DRIVE.test(normalized)
    ? normalized.toLowerCase()
    : normalized
}

export function findProjectRoot(projectRoots: Record<string, string>, source: string) {
  if (Object.hasOwn(projectRoots, source))
    return projectRoots[source]
  const normalized = normalizePathKey(source)
  if (!RE_WINDOWS_DRIVE.test(normalized))
    return undefined
  for (const [file, root] of Object.entries(projectRoots)) {
    if (normalizePathKey(file) === normalized)
      return root
  }
  return undefined
}

export function createSnippetService(getProjectRoots: () => Record<string, string>): LanguageServicePlugin {
  return {
    capabilities: { documentLinkProvider: {} },
    create(context) {
      return {
        async provideDocumentLinks(document) {
          const embedded = context.decodeEmbeddedDocumentUri(URI.parse(document.uri))
          if (embedded?.[0].scheme !== 'file' || !embedded[1].startsWith('content_'))
            return

          const source = slash(embedded[0].fsPath)
          const root = findProjectRoot(getProjectRoots(), source)
          if (!root)
            return

          const normalizedRoot = normalizePathKey(root)
          const links: DocumentLink[] = []
          let realRootPromise: Promise<string> | undefined

          for (const { line, column, length, filepath } of findSnippetImports(document.getText())) {
            const target = resolveSnippetPath(filepath, root, source)
            if (!isPathInsideRoots(normalizePathKey(target), [normalizedRoot]))
              continue

            try {
              const [realRoot, realTarget] = await Promise.all([
                realRootPromise ??= realpath(root),
                realpath(target),
              ])
              if (
                !isPathInsideRoots(normalizePathKey(realTarget), [
                  normalizePathKey(realRoot),
                ])
                || !(await stat(realTarget)).isFile()
              ) {
                continue
              }

              links.push({
                range: {
                  start: { line, character: column },
                  end: { line, character: column + length },
                },
                target: URI.file(realTarget).toString(),
              })
            }
            catch {
              // Missing, invalid, or inaccessible targets have no link.
            }
          }
          return links
        },
      }
    },
  }
}
