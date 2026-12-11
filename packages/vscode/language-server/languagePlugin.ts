import type { SlidevMarkdown } from '@slidev/types'
import type { LanguagePlugin, VirtualCode } from '@volar/language-core'
import type { URI } from 'vscode-uri'
import { parseSync } from '@slidev/parser'

export const slidevLanguagePlugin: LanguagePlugin<URI> = {
  getLanguageId() {
    return undefined
  },
  createVirtualCode(uri, languageId, snapshot) {
    if (languageId === 'markdown') {
      const source = snapshot.getText(0, snapshot.getLength())
      const parsed = parseSync(source, uri.fsPath, {
        noParseYAML: true,
        preserveCR: true,
      })

      return {
        id: 'root',
        languageId: 'markdown',
        mappings: [],
        embeddedCodes: [
          ...getEmbeddedCodes(parsed, source.startsWith('\uFEFF')
            ? 1
            : 0),
        ],
        snapshot,
      }
    }
  },
}

function* getEmbeddedCodes(parsed: SlidevMarkdown, bomLength: number): Generator<VirtualCode> {
  const lines = parsed.raw.split('\n')
  function lineToPos(line: number) {
    let pos = bomLength
    for (let i = 0; i <= line && i < lines.length; i++) {
      pos += lines[i].length + 1
    }
    return pos
  }
  for (const { frontmatterRaw, raw, start, content, index } of parsed.slides) {
    if (frontmatterRaw != null) {
      yield {
        id: `frontmatter_${index}`,
        languageId: 'yaml',
        snapshot: {
          getText: (start, end) => frontmatterRaw.substring(start, end),
          getLength: () => frontmatterRaw.length,
          getChangeRange: () => undefined,
        },
        mappings: [
          {
            sourceOffsets: [
              lineToPos(start),
            ],
            generatedOffsets: [0],
            lengths: [frontmatterRaw.length],
            data: {
              verification: true,
              completion: true,
              semantic: true,
              navigation: true,
              structure: true,
              format: true,
            },
          },
        ],
        embeddedCodes: [],
      }
    }
    // The parser trims slide content after removing frontmatter and notes.
    const bodyStart = frontmatterRaw == null
      ? 0
      : raw.indexOf(frontmatterRaw) + frontmatterRaw.length + 3
    const contentOffset = raw.indexOf(content, bodyStart)
    if (content && contentOffset >= 0) {
      yield {
        id: `content_${index}`,
        languageId: 'markdown',
        snapshot: {
          getText: (start, end) => content.substring(start, end),
          getLength: () => content.length,
          getChangeRange: () => undefined,
        },
        mappings: [
          {
            sourceOffsets: [
              lineToPos(start - 1) + contentOffset,
            ],
            generatedOffsets: [0],
            lengths: [content.length],
            data: {
              verification: true,
              completion: true,
              semantic: true,
              navigation: true,
              structure: true,
              format: false,
            },
          },
        ],
        embeddedCodes: [],
      }
    }
  }
}
