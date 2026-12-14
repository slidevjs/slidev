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
  it('tokenizes nested: true frontmatter as standard YAML in TextMate grammar', async () => {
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
      '---',
      'nested: true',
      'layout: center',
      '---',
      '',
      '# Nested 1A',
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

    expect(tokenized[2]).toContainEqual(expect.objectContaining({
      text: '---',
      scopes: expect.arrayContaining(['punctuation.definition.frontmatter.slidev']),
    }))
    expect(tokenized[3].some(t => t.scopes.includes('entity.name.tag.yaml'))).toBe(true)
    expect(tokenized[3]).toContainEqual(expect.objectContaining({
      text: 'true',
      scopes: expect.arrayContaining(['constant.language.boolean.yaml']),
    }))
    expect(tokenized[4].some(t => t.scopes.includes('entity.name.tag.yaml'))).toBe(true)
    expect(tokenized[7]).toContainEqual(expect.objectContaining({
      text: '#',
      scopes: expect.arrayContaining(['markup.heading.markdown']),
    }))

    highlighter.dispose()
  })

  it('maps nested: true YAML frontmatter and markdown content offsets in Volar virtual codes', () => {
    const source = [
      '# Topic',
      '',
      '---',
      'nested: true',
      'layout: center',
      '---',
      '',
      '# Detail',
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
    expect(source.slice(yamlStart, yamlStart + yamlLen)).toBe('nested: true\nlayout: center\n')

    const contents = embedded
      .filter(c => c.languageId === 'markdown')
      .map((c) => {
        const start = c.mappings[0].sourceOffsets[0]
        const len = c.mappings[0].lengths[0]
        return source.slice(start, start + len)
      })
    expect(contents).toEqual(['# Topic', '# Detail'])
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
