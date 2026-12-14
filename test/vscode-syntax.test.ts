import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createHighlighterCore } from 'shiki/core'
import { createOnigurumaEngine } from 'shiki/engine/oniguruma'
import langMarkdown from 'shiki/langs/markdown.mjs'
import langTs from 'shiki/langs/ts.mjs'
import langYaml from 'shiki/langs/yaml.mjs'
import themeVitesseDark from 'shiki/themes/vitesse-dark.mjs'
import { describe, expect, it } from 'vitest'
import { URI } from 'vscode-uri'
import { slidevLanguagePlugin } from '../packages/vscode/language-server/languagePlugin'

function readJson(relativePath: string) {
  return JSON.parse(readFileSync(fileURLToPath(new URL(relativePath, import.meta.url)), 'utf8'))
}

describe('vS Code Slidev syntax support for nested slides', () => {
  it('tokenizes --- nested separators and YAML frontmatter in TextMate grammar', async () => {
    const slidevGrammar = readJson('../packages/vscode/syntaxes/slidev.tmLanguage.json')
    const injectGrammar = {
      ...readJson('../packages/vscode/syntaxes/markdown.json'),
      injectTo: ['text.html.markdown'],
    }
    const highlighter = await createHighlighterCore({
      themes: [themeVitesseDark],
      langs: [
        langMarkdown,
        langYaml,
        langTs,
        slidevGrammar,
        injectGrammar,
      ],
      engine: createOnigurumaEngine(import('shiki/wasm')),
    })

    const grammar = highlighter.getLanguage('markdown')
    const lines = [
      '# Column 1',
      '',
      '--- nested',
      '',
      '# Nested 1A',
      '',
      '--- nested',
      'title: Detail',
      'layout: center',
      '---',
      '',
      '# Nested 1B',
      '',
      '---',
      'nested: true',
      '---',
      '',
      '--- other',
      '',
      '# Column 2',
    ]

    let ruleStack: any = null
    const tokenized = lines.map((line) => {
      const res = grammar.tokenizeLine(line, ruleStack)
      ruleStack = res.ruleStack
      return res.tokens.map(token => ({
        text: line.slice(token.startIndex, token.endIndex),
        scopes: token.scopes,
      }))
    })

    // Line 3: `--- nested` without frontmatter
    expect(tokenized[2]).toContainEqual(expect.objectContaining({
      text: '---',
      scopes: expect.arrayContaining(['punctuation.definition.frontmatter.slidev']),
    }))
    expect(tokenized[2]).toContainEqual(expect.objectContaining({
      text: 'nested',
      scopes: expect.arrayContaining(['keyword.other.nested.slidev']),
    }))
    // Line 5: `# Nested 1A` exits frontmatter and highlights as markdown heading
    expect(tokenized[4]).toContainEqual(expect.objectContaining({
      text: '#',
      scopes: expect.arrayContaining(['markup.heading.markdown']),
    }))

    // Line 7-10: `--- nested` with YAML frontmatter
    expect(tokenized[6]).toContainEqual(expect.objectContaining({
      text: 'nested',
      scopes: expect.arrayContaining(['keyword.other.nested.slidev']),
    }))
    expect(tokenized[7].some(t => t.scopes.includes('entity.name.tag.yaml'))).toBe(true)
    expect(tokenized[8].some(t => t.scopes.includes('entity.name.tag.yaml'))).toBe(true)
    expect(tokenized[11]).toContainEqual(expect.objectContaining({
      text: '#',
      scopes: expect.arrayContaining(['markup.heading.markdown']),
    }))

    // Line 15: `nested: true` inside regular frontmatter
    expect(tokenized[14].some(t => t.scopes.includes('entity.name.tag.yaml'))).toBe(true)
    expect(tokenized[14]).toContainEqual(expect.objectContaining({
      text: 'true',
      scopes: expect.arrayContaining(['constant.language.boolean.yaml']),
    }))

    // Line 18: `--- other` does not receive the nested keyword scope
    expect(tokenized[17].some(t => t.scopes.includes('keyword.other.nested.slidev'))).toBe(false)
    expect(tokenized[19]).toContainEqual(expect.objectContaining({
      text: '#',
      scopes: expect.arrayContaining(['markup.heading.markdown']),
    }))

    highlighter.dispose()
  })

  it('maps YAML frontmatter and markdown content offsets under --- nested in Volar virtual codes', () => {
    const source = [
      '# Topic',
      '',
      '--- nested',
      '',
      '# Detail',
      '',
      '--- nested',
      'layout: center',
      '---',
      '',
      '# More detail',
    ].join('\n')

    const virtualCode = slidevLanguagePlugin.createVirtualCode!(
      URI.file('/slides.md'),
      'markdown',
      {
        getText: (start, end) => source.slice(start, end),
        getLength: () => source.length,
        getChangeRange: () => undefined,
      },
      {} as any,
    )

    const embedded = virtualCode?.embeddedCodes ?? []
    const yamlBlock = embedded.find(c => c.languageId === 'yaml')
    expect(yamlBlock).toBeDefined()
    const yamlStart = yamlBlock!.mappings[0].sourceOffsets[0]
    const yamlLen = yamlBlock!.mappings[0].lengths[0]
    expect(source.slice(yamlStart, yamlStart + yamlLen)).toBe('layout: center\n')

    const contents = embedded
      .filter(c => c.languageId === 'markdown')
      .map((c) => {
        const start = c.mappings[0].sourceOffsets[0]
        const len = c.mappings[0].lengths[0]
        return source.slice(start, start + len)
      })
    expect(contents).toEqual(['# Topic', '# Detail', '# More detail'])
  })

  it('includes nested property in frontmatter schema and omits it from top-level headmatter schema', () => {
    const frontmatterSchema = readJson('../packages/vscode/schema/frontmatter.json')
    expect(frontmatterSchema.definitions.Frontmatter.properties.nested).toMatchObject({
      type: 'boolean',
      default: false,
    })

    const headmatterSchema = readJson('../packages/vscode/schema/headmatter.json')
    expect(headmatterSchema.definitions.Headmatter.properties.nested).toBeUndefined()
  })
})
