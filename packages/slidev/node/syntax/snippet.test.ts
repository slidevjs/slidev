import fs from 'node:fs'
import os from 'node:os'
import MarkdownExit from 'markdown-exit'
import path from 'pathe'
import { expect, it } from 'vitest'
import MarkdownItSnippet, { resolveSnippetImport } from './snippet'

const fixturesRoot = path.join(__dirname, '../../../../test/fixtures/')

const options = {
  userRoot: fixturesRoot,
  userWorkspaceRoot: fixturesRoot,
  roots: [fixturesRoot],
  data: {
    watchFiles: {},
    slides: [
      {
        index: 0,
        source: {
          filepath: path.join(fixturesRoot, 'test.md'),
        },
      },
    ],
  },
} as any

it('snippet import', async () => {
  const md = MarkdownExit()
  md.use(MarkdownItSnippet, options)

  const result = await md.renderAsync('<<< @/snippets/snippet.ts#snippet', { id: 'slides.md__slidev_1.md' })

  expect(result).toMatchInlineSnapshot(`
    "<pre><code class="language-ts">function _foo() {
      // ...
    }
    </code></pre>
    "
  `)
})

it('snippet in indented block', async () => {
  const md = MarkdownExit()
  md.use(MarkdownItSnippet, options)

  const result = await md.renderAsync('- item\n   <<< @/snippets/snippet.ts#snippet', { id: 'slides.md__slidev_1.md' })

  expect(result).toMatchInlineSnapshot(`
    "<ul>
    <li>item<pre><code class="language-ts">function _foo() {
      // ...
    }
    </code></pre>
    </li>
    </ul>
    "
  `)
})

it('not transform in code block', async () => {
  const md = MarkdownExit()
  md.use(MarkdownItSnippet, options)

  const result = await md.renderAsync('```\n<<< @/snippets/snippet.ts\n```', { id: 'slides.md__slidev_1.md' })

  expect(result).toMatchInlineSnapshot(`
    "<pre><code>&lt;&lt;&lt; @/snippets/snippet.ts
    </code></pre>
    "
  `)
})

it('resolves a snippet path that stays inside the allowed roots', () => {
  const slide = {
    source: {
      filepath: path.join(fixturesRoot, 'test.md'),
    },
  } as any
  const result = resolveSnippetImport('<<< @/snippets/snippet.ts#snippet', fixturesRoot, slide, [fixturesRoot])
  expect(result?.src).toBe(path.join(fixturesRoot, 'snippets/snippet.ts').replaceAll('\\', '/'))
})

it('throws when a snippet path escapes the allowed roots', () => {
  const slide = {
    source: {
      filepath: path.join(fixturesRoot, 'test.md'),
    },
  } as any
  expect(() => resolveSnippetImport('<<< ../../../../../outside.ts', fixturesRoot, slide, [fixturesRoot]))
    .toThrow(/escapes the project root/)
})

it('attaches snippet metadata with userRoot-relative path and disableWatch on the fence token', async () => {
  const data = {
    watchFiles: {} as Record<string, Set<number>>,
    slides: options.data.slides,
  }
  const md = MarkdownExit()
  md.use(MarkdownItSnippet, { ...options, data })

  const tokens = md.parse('<<< @/snippets/snippet.ts {monaco-write}', { id: 'slides.md__slidev_1.md' })
  const fence = tokens.find(t => t.type === 'fence')

  expect(fence?.info).toBe('ts {monaco-write}')
  expect(fence?.meta?.snippet.userRelativePath).toBe('snippets/snippet.ts')
  expect(path.resolve(fixturesRoot, fence?.meta?.snippet.userRelativePath))
    .toBe(path.join(fixturesRoot, 'snippets/snippet.ts'))
  expect(data.watchFiles).toEqual({
    [path.join(fixturesRoot, 'snippets/snippet.ts').replaceAll('\\', '/')]: new Set([0]),
  })

  fence?.meta?.snippet.disableWatch()
  expect(data.watchFiles).toEqual({})
})

it('registers the snippet in the current watchFiles after the data is reloaded', async () => {
  const data = {
    watchFiles: {} as Record<string, Set<number>>,
    slides: options.data.slides,
  }
  const md = MarkdownExit()
  md.use(MarkdownItSnippet, { ...options, data })

  // The dev server swaps in fresh objects when it reloads the slides.
  data.watchFiles = {}
  data.slides = [
    {
      index: 0,
      source: {
        filepath: path.join(fixturesRoot, 'test.md'),
      },
    },
  ]

  await md.renderAsync('<<< @/snippets/snippet.ts', { id: 'slides.md__slidev_1.md' })

  expect(data.watchFiles).toEqual({
    [path.join(fixturesRoot, 'snippets/snippet.ts')]: new Set([0]),
  })
})

it.each([
  [
    'closed without a name',
    ['#region Inner', 'var b = 2;', '#endregion'],
  ],
  [
    'left unclosed inside a named region',
    [
      '#region Inner',
      '#region Unclosed',
      'var b = 2;',
      '#endregion Inner',
    ],
  ],
  [
    'closed with a trailing comment',
    ['#region Inner', 'var b = 2;', '#endregion // Inner'],
  ],
  [
    'closed with other text',
    ['#region Inner', 'var b = 2;', '#endregion Inner helpers'],
  ],
])('keeps the whole region around nested regions %s', (_, inner) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'slidev-snippet-'))
  fs.writeFileSync(path.join(root, 'demo.cs'), [
    '#region Outer',
    'var a = 1;',
    ...inner,
    'var c = 3;',
    '#endregion',
    'var outside = 4;',
  ].join('\n'))

  try {
    const slide = {
      source: {
        filepath: path.join(root, 'slides.md'),
      },
    } as any
    const snippet = resolveSnippetImport('<<< @/demo.cs#Outer', root, slide)

    expect(snippet!.content).toBe('var a = 1;\nvar b = 2;\nvar c = 3;')
  }
  finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})

it.each([
  'mul_region-1',
  '곱셈',
  '掛け算',
  'умножение',
  'गुणा',
  'área'.normalize('NFD'),
])('imports a region named %s', (name) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'slidev-snippet-'))
  fs.writeFileSync(path.join(root, 'demo.ts'), [
    'const outside = 1',
    `// #region ${name}`,
    'const inside = 2',
    `// #endregion ${name}`,
  ].join('\n'))

  try {
    const slide = {
      source: {
        filepath: path.join(root, 'slides.md'),
      },
    } as any
    const snippet = resolveSnippetImport(`<<< @/demo.ts#${name} js {1}`, root, slide)

    expect(snippet).toMatchObject({
      content: 'const inside = 2',
      filepath: '@/demo.ts',
      lang: 'js',
      meta: '{1}',
    })
  }
  finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})
