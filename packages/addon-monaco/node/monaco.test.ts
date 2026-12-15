import type { ResolvedSlidevOptions } from '@slidev/types'
import MarkdownExit from 'markdown-exit'
import path from 'pathe'
import * as shiki from 'shiki'
import { beforeEach, describe, expect, it } from 'vitest'
import { MarkdownItCodeblocks } from '../../slidev/node/syntax/codeblock'
import MarkdownItSnippet from '../../slidev/node/syntax/snippet'
import {
  extractMonacoBlockLanguages,
  generateMonacoRunDepsModule,
  generateMonacoTypesModule,
  monacoTransformer,
  monacoWriterWhitelist,
} from './index'

const fixturesRoot = path.join(__dirname, '../../../test/fixtures/')

function createMarkdown(config: Record<string, any> = { monaco: true }, mode: 'dev' | 'build' = 'dev') {
  const data = {
    config,
    watchFiles: {} as Record<string, Set<number>>,
    slides: [
      {
        index: 0,
        source: {
          filepath: path.join(fixturesRoot, 'test.md'),
        },
      },
    ],
  }
  const md = MarkdownExit({ html: true })
  const options = {
    userRoot: fixturesRoot,
    userWorkspaceRoot: fixturesRoot,
    roots: [fixturesRoot],
    data,
    mode,
    utils: {
      shiki,
      shikiOptions: { theme: 'nord' },
    },
  } as any
  md.use(MarkdownItSnippet, options)
  md.use(MarkdownItCodeblocks, options, [monacoTransformer])
  return { md, data }
}

describe('@slidev/addon-monaco transformer', () => {
  beforeEach(() => {
    monacoWriterWhitelist.clear()
  })

  it('supports nested objects in Monaco options', async () => {
    const { md } = createMarkdown()
    const result = await md.renderAsync([
      '```ts {monaco} { editorOptions: { wordWrap:\'on\'} }',
      'console.log(\'HelloWorld\')',
      '```',
    ].join('\n'))

    expect(result).toContain('<Monaco v-bind="{ editorOptions: { wordWrap:\'on\'} }"')
  })

  it('ignores trailing meta after Monaco options', async () => {
    const { md } = createMarkdown()
    const result = await md.renderAsync([
      '```ts {monaco-run} { autorun: false } twoslash',
      'console.log(\'HelloWorld\')',
      '```',
    ].join('\n'))

    expect(result).toContain('<Monaco v-bind="{ autorun: false }" runnable')
  })

  it('handles {monaco-diff} separator', async () => {
    const { md } = createMarkdown()
    const result = await md.renderAsync([
      '```ts {monaco-diff}',
      'const a = 1',
      '~~~',
      'const a = 2',
      '```',
    ].join('\n'))

    expect(result).toContain('<Monaco ')
    expect(result).toContain('diff-lz="')
  })

  it('whitelists {monaco-write} snippet and disables watchFiles to avoid HMR loops', async () => {
    const { md, data } = createMarkdown()
    const result = await md.renderAsync('<<< @/snippets/snippet.ts {monaco-write}', { id: 'slides.md__slidev_1.md' })

    expect([...monacoWriterWhitelist]).toEqual(['snippets/snippet.ts'])
    expect(result).toContain('writable="snippets/snippet.ts"')
    expect(path.resolve(fixturesRoot, [...monacoWriterWhitelist][0]))
      .toBe(path.join(fixturesRoot, 'snippets/snippet.ts'))
    expect(data.watchFiles).toEqual({})
  })

  it('falls back to normal codeblock for {monaco} and {monaco-write} when monaco: false', async () => {
    const { md, data } = createMarkdown({ monaco: false })
    const result = await md.renderAsync('<<< @/snippets/snippet.ts {monaco-write}', { id: 'slides.md__slidev_1.md' })

    expect([...monacoWriterWhitelist]).toEqual([])
    expect(result).not.toContain('<Monaco')
    expect(Object.keys(data.watchFiles)).toHaveLength(1)
  })
})

describe('@slidev/addon-monaco shiki & virtual modules', () => {
  it('extracts languages from monaco codeblocks only', () => {
    const langs = extractMonacoBlockLanguages({
      data: {
        slides: [
          {
            source: { raw: '```python {monaco}\nprint(1)\n```' },
          },
          {
            source: { raw: '```go {monaco-run}\npackage main\n```' },
          },
          {
            source: { raw: '```rust {monaco-diff}\nfn a() {}\n```' },
          },
          {
            source: { raw: '```ruby\nputs 1\n```' },
          },
        ],
      },
    } as unknown as ResolvedSlidevOptions)

    expect(langs).toEqual(['python', 'go', 'rust'])
  })

  it('generates empty default export when monaco-run-deps has no deps', async () => {
    const code = await generateMonacoRunDepsModule({
      userRoot: fixturesRoot,
      data: {
        features: { monaco: false },
        config: {
          monacoTypesAdditionalPackages: [],
          monacoRunAdditionalDeps: [],
        },
      },
    } as unknown as ResolvedSlidevOptions, async () => null)

    expect(code).toBe('export default {}\n')
  })

  it('skips unresolved specifiers cleanly in monaco-run-deps', async () => {
    const code = await generateMonacoRunDepsModule({
      userRoot: fixturesRoot,
      data: {
        features: {
          monaco: {
            types: [],
            deps: ['resolved-pkg', 'missing-pkg'],
          },
        },
        config: {
          monacoTypesAdditionalPackages: [],
          monacoRunAdditionalDeps: [],
        },
      },
    } as unknown as ResolvedSlidevOptions, async specifier => specifier === 'resolved-pkg'
      ? { id: '/abs/resolved.js' }
      : null)

    expect(code).toContain('import * as vendored0 from "/abs/resolved.js"')
    expect(code).toContain('"resolved-pkg": vendored0,')
    expect(code).not.toContain('missing-pkg')
  })

  it('imports addFile from addon client/setup-monaco.ts and filters ignored packages', async () => {
    const code = await generateMonacoTypesModule({
      userRoot: fixturesRoot,
      data: {
        features: {
          monaco: {
            types: ['vue', 'ignored-pkg'],
            deps: [],
          },
        },
        config: {
          monacoTypesSource: 'local',
          monacoTypesAdditionalPackages: [],
          monacoTypesIgnorePackages: ['ignored-*'],
        },
      },
      utils: {},
    } as unknown as ResolvedSlidevOptions)

    expect(code).toContain('import { addFile } from "/@fs/')
    expect(code).toContain('client/setup-monaco.ts"')
    expect(code).toContain('pkg=vue')
    expect(code).not.toContain('ignored-pkg')
  })
})
