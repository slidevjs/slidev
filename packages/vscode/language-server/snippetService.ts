import type { LanguageServicePlugin } from '@volar/language-server'
import type { DocumentLink } from '@volar/language-server/node'
import { realpath, stat } from 'node:fs/promises'
import { slash } from '@antfu/utils'
import { RE_SNIPPET_IMPORT, resolveSnippetPath } from '@slidev/parser'
import { isPathInsideRoots } from '@slidev/parser/fs'
import MarkdownExit from 'markdown-exit'
import { URI } from 'vscode-uri'

const markdown = new MarkdownExit({ html: true })
markdown.block.ruler.before('fence', 'snippet_link', (state, line, _endLine, silent) => {
  const start = state.bMarks[line] + state.tShift[line]
  const match = state.src.slice(start, state.eMarks[line]).match(RE_SNIPPET_IMPORT)
  if (!match)
    return false
  if (silent)
    return true

  const [, filepath, region = ''] = match
  const column = start - state.src.lastIndexOf('\n', start - 1) - 1 + match[0].indexOf(filepath, 3)
  const token = state.push('snippet_link', '', 0)
  token.meta = {
    line,
    column,
    filepath,
    length: filepath.length + region.length,
  }
  state.line = line + 1
  return true
}, {
  alt: [
    'paragraph',
    'reference',
    'blockquote',
    'list',
  ],
})

export function createSnippetService(projectRoots: Record<string, string> = {}): LanguageServicePlugin {
  return {
    capabilities: { documentLinkProvider: {} },
    create(context) {
      return {
        async provideDocumentLinks(document) {
          const embedded = context.decodeEmbeddedDocumentUri(URI.parse(document.uri))
          if (embedded?.[0].scheme !== 'file' || !embedded[1].startsWith('content_'))
            return

          const source = slash(embedded[0].fsPath)
          const root = Object.hasOwn(projectRoots, source)
            ? projectRoots[source]
            : undefined
          if (!root)
            return

          const tokens = markdown.parse(document.getText(), {})
          const links: DocumentLink[] = []
          for (const token of tokens) {
            if (token.type !== 'snippet_link')
              continue

            const { line, column, filepath, length } = token.meta
            const target = resolveSnippetPath(filepath, root, source)
            if (!isPathInsideRoots(target, [root]))
              continue

            try {
              const [realRoot, realTarget] = await Promise.all([
                realpath(root),
                realpath(target),
              ])
              if (!isPathInsideRoots(realTarget, [realRoot]) || !(await stat(realTarget)).isFile())
                continue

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
