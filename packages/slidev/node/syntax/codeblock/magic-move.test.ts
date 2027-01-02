import lz from 'lz-string'
import MarkdownExit from 'markdown-exit'
import path from 'pathe'
import * as shiki from 'shiki'
import { expect, it } from 'vitest'
import { MarkdownItCodeblocks } from '.'

it('resolves snippet imports before magic move validation', async () => {
  const md = MarkdownExit({ html: true })
  const userRoot = path.join(__dirname, '../../../../../test/fixtures/')
  const watchFiles: Record<string, Set<number>> = {}

  md.use(MarkdownItCodeblocks, {
    userRoot,
    data: {
      watchFiles,
      slides: [
        {
          index: 0,
          source: {
            filepath: path.join(userRoot, 'test.md'),
          },
        },
      ],
      config: { lineNumbers: false },
    },
    utils: {
      shiki,
      shikiOptions: { theme: 'nord' },
    },
  } as any, [])

  const result = await md.renderAsync([
    '````md magic-move',
    '<<< @/snippets/snippet.ts#snippet ts',
    '<<< @/snippets/snippet.ts ts {1}',
    '````',
  ].join('\n'), { id: 'slides.md__slidev_1.md' })

  expect(result).toContain('<ShikiMagicMove ')
  expect(result).toContain(':step-ranges=\'[[],["1"]]\'')

  const encodedSteps = result.match(/steps-lz=([^ ]+)/)?.[1]?.slice(1, -1)
  expect(encodedSteps).toBeTruthy()

  const steps = JSON.parse(lz.decompressFromBase64(encodedSteps!)!) as Array<{ lang: string }>
  expect(steps).toHaveLength(2)
  expect(steps.map(step => step.lang)).toEqual(['ts', 'ts'])

  const watched = Object.values(watchFiles)
  expect(watched).toHaveLength(1)
  expect(watched[0]).toEqual(new Set([0]))
})

it('resolves snippet imports from the workspace root', async () => {
  const md = MarkdownExit({ html: true })
  const userWorkspaceRoot = path.join(__dirname, '../../../../../test/fixtures/')
  const userRoot = path.join(userWorkspaceRoot, 'markdown')

  md.use(MarkdownItCodeblocks, {
    userRoot,
    userWorkspaceRoot,
    roots: [userRoot],
    data: {
      watchFiles: {},
      slides: [
        {
          index: 0,
          source: {
            filepath: path.join(userRoot, 'minimal.md'),
          },
        },
      ],
      config: { lineNumbers: false },
    },
    utils: {
      shiki,
      shikiOptions: { theme: 'nord' },
    },
  } as any, [])

  const result = await md.renderAsync([
    '````md magic-move',
    '<<< ../snippets/snippet.ts',
    '````',
  ].join('\n'), { id: 'slides.md__slidev_1.md' })

  expect(result).toContain('<ShikiMagicMove ')

  await expect(md.renderAsync([
    '````md magic-move',
    '<<< ../../../outside.ts',
    '````',
  ].join('\n'), { id: 'slides.md__slidev_1.md' })).rejects.toThrow('Code snippet path escapes the project root')
})

it('keeps step languages containing `#` or `+`', async () => {
  const md = MarkdownExit({ html: true })

  md.use(MarkdownItCodeblocks, {
    data: {
      config: { lineNumbers: false },
    },
    utils: {
      shiki,
      shikiOptions: { theme: 'nord' },
    },
  } as any, [])

  const result = await md.renderAsync([
    '````md magic-move',
    '```c#',
    'var a = 1;',
    '```',
    '```c++',
    'int a = 1;',
    '```',
    '````',
  ].join('\n'))

  const encodedSteps = result.match(/steps-lz=([^ ]+)/)?.[1]?.slice(1, -1)
  expect(encodedSteps).toBeTruthy()

  const steps = JSON.parse(lz.decompressFromBase64(encodedSteps!)!) as Array<{ lang: string }>
  expect(steps.map(step => step.lang)).toEqual(['c#', 'c++'])
})

it('keeps steps with spaces in the highlighted lines', async () => {
  const md = MarkdownExit({ html: true })

  md.use(MarkdownItCodeblocks, {
    data: {
      config: { lineNumbers: false },
    },
    utils: {
      shiki,
      shikiOptions: { theme: 'nord' },
    },
  } as any, [])

  const result = await md.renderAsync([
    '````md magic-move',
    '```ts {1, 3}',
    'a',
    '```',
    '```ts {1 | 2} {lines:true}',
    'b',
    '```',
    '````',
  ].join('\n'))

  expect(result).toContain(':step-ranges=\'[["1, 3"],["1","2"]]\'')
})

it.each([
  ['options but no highlighted lines', '```ts {lines:true}', '```'],
  ['a title and options', '```ts [foo.ts] {lines:true}', '```'],
  ['attributes after the language', '```ts foo=bar', '```'],
  ['spaces after the closing fence', '```ts', '```  '],
  ['tildes', '~~~ts', '~~~'],
  ['indentation', '  ```ts', '  ```'],
])('keeps a step with %s', async (_, open, close) => {
  const md = MarkdownExit({ html: true })

  md.use(MarkdownItCodeblocks, {
    data: {
      config: { lineNumbers: false },
    },
    utils: {
      shiki,
      shikiOptions: { theme: 'nord' },
    },
  } as any, [])

  const result = await md.renderAsync([
    '````md magic-move',
    '```ts',
    'let a = 1',
    '```',
    open,
    'let a = 2',
    close,
    '````',
  ].join('\n'))

  const encodedSteps = result.match(/steps-lz=([^ ]+)/)?.[1]?.slice(1, -1)
  const steps = JSON.parse(lz.decompressFromBase64(encodedSteps!)!) as Array<{ code: string, lang: string, lineNumbers?: boolean }>
  expect(steps.map(step => step.code)).toEqual(['let a = 1', 'let a = 2'])
  expect(steps[1].lang).toBe('ts')
  expect(!!steps[1].lineNumbers).toBe(open.includes('lines:true'))
})

it('uses the default and fallback languages like regular code blocks', async () => {
  const md = MarkdownExit({ html: true })

  md.use(MarkdownItCodeblocks, {
    data: {
      config: { lineNumbers: false },
    },
    utils: {
      shiki,
      shikiOptions: { theme: 'nord', defaultLanguage: 'ts', fallbackLanguage: 'js' },
    },
  } as any, [])

  const result = await md.renderAsync([
    '````md magic-move',
    '```',
    'let a = 1',
    '```',
    '```not-a-real-lang',
    'let a = 2',
    '```',
    '````',
  ].join('\n'))

  const encodedSteps = result.match(/steps-lz=([^ ]+)/)?.[1]?.slice(1, -1)
  const steps = JSON.parse(lz.decompressFromBase64(encodedSteps!)!) as Array<{ code: string, lang: string }>
  expect(steps.map(step => step.code)).toEqual(['let a = 1', 'let a = 2'])
  expect(steps.map(step => step.lang)).toEqual(['ts', 'js'])
})

it('shows a step in an unknown language as text by default', async () => {
  const md = MarkdownExit({ html: true })

  md.use(MarkdownItCodeblocks, {
    data: {
      config: { lineNumbers: false },
    },
    utils: {
      shiki,
      shikiOptions: { theme: 'nord' },
    },
  } as any, [])

  const result = await md.renderAsync([
    '````md magic-move',
    '```not-a-real-lang',
    'hello world',
    '```',
    '````',
  ].join('\n'))

  const encodedSteps = result.match(/steps-lz=([^ ]+)/)?.[1]?.slice(1, -1)
  const steps = JSON.parse(lz.decompressFromBase64(encodedSteps!)!) as Array<{ code: string, lang: string }>
  expect(steps.map(step => [step.code, step.lang])).toEqual([
    ['hello world', 'text'],
  ])
})
