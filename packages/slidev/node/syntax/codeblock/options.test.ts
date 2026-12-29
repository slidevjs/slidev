import { MarkdownItKatex } from '@slidev/addon-katex'
import { mermaidTransformer } from '@slidev/addon-mermaid'
import { monacoTransformer } from '@slidev/addon-monaco'
import { plantUmlTransformer } from '@slidev/addon-plantuml'
import { MarkdownItTypstMath } from '@slidev/addon-typst'
import { compileTemplate } from '@vue/compiler-sfc'
import MarkdownExit from 'markdown-exit'
import * as shiki from 'shiki'
import { expect, it } from 'vitest'
import { MarkdownItCodeblocks } from '.'
import MarkdownItShiki from '../shiki'

const compiler = {
  tryHtml: () => ({
    hasError: () => false,
    result: {
      html: () => '',
      body: () => '<math></math>',
    },
  }),
} as any

it.each([
  ['code block', '```ts {1} {foo: "a > b"}\nlet a = 1\n```'],
  ['magic move', '````md magic-move {foo: "a > b"}\n```ts\nlet a = 1\n```\n````'],
  ['Monaco editor', '```ts {monaco} {foo: "a > b"}\nlet a = 1\n```'],
  ['Mermaid diagram', '```mermaid {foo: "a > b"}\ngraph TD\n```'],
  ['PlantUML diagram', '```plantuml {foo: "a > b"}\nA -> B\n```'],
  ['KaTeX block', '$$ {1} {foo: "a > b"}\nx\n$$'],
  ['Typst block', '$$ {1} {foo: "a > b"}\nx\n$$'],
])('accepts double quotes in the options of a %s', async (type, source) => {
  const md = MarkdownExit({ html: true })
  const options = {
    data: {
      config: { monaco: true },
    },
    mode: 'dev',
    utils: {
      shiki,
      shikiOptions: { theme: 'nord' },
    },
  } as any

  md.use(await MarkdownItShiki(options))
  md.use(MarkdownItCodeblocks, options, [mermaidTransformer, plantUmlTransformer, monacoTransformer])
  if (type === 'Typst block')
    md.use(MarkdownItTypstMath, compiler)
  else
    md.use(MarkdownItKatex)

  const { code, errors } = compileTemplate({
    source: await md.renderAsync(source),
    filename: 'slide.vue',
    id: 'slide',
  })

  expect(errors).toEqual([])
  expect(code).toContain('{foo: "a > b"}')
})
