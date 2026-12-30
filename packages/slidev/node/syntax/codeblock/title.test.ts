import { compileTemplate } from '@vue/compiler-sfc'
import MarkdownExit from 'markdown-exit'
import * as shiki from 'shiki'
import { expect, it } from 'vitest'
import { MarkdownItCodeblocks } from '.'
import MarkdownItShiki from '../shiki'

const titles = [
  'What\'s new',
  'say "hi"',
  'src\\main.ts',
  '日本語 & <T>.ts',
  'a &quot; b',
  'pages/[id].vue',
  'app/[[...slug]]/page.tsx',
  'items[0',
]

it.each(titles.flatMap(title => [
  [title, 'code block', `\`\`\`ts [${title}]\nlet a = 1\n\`\`\``],
  [title, 'magic move', `\`\`\`\`md magic-move [${title}]\n\`\`\`ts\nlet a = 1\n\`\`\`\n\`\`\`\``],
]))('keeps the title `%s` of a %s', async (title, _, source) => {
  const md = MarkdownExit({ html: true })
  const options = {
    data: { config: {} },
    mode: 'dev',
    utils: {
      shiki,
      shikiOptions: { theme: 'nord' },
    },
  } as any

  md.use(await MarkdownItShiki(options))
  md.use(MarkdownItCodeblocks, options, [])

  const { code, errors } = compileTemplate({
    source: await md.renderAsync(source),
    filename: 'slide.vue',
    id: 'slide',
  })

  expect(errors).toEqual([])
  expect(code).toContain(`title: ${JSON.stringify(title)}`)
})

it('keeps options and highlighted lines after a title with brackets', async () => {
  const md = MarkdownExit({ html: true })
  const options = {
    data: { config: {} },
    mode: 'dev',
    utils: {
      shiki,
      shikiOptions: { theme: 'nord' },
    },
  } as any

  md.use(await MarkdownItShiki(options))
  md.use(MarkdownItCodeblocks, options, [])

  const block = '```ts [server/[id].ts] {1|2} {lines:true}\nlet a = 1\nlet b = 2\n```'
  const codeBlock = await md.renderAsync(block)
  expect(codeBlock).toContain('v-bind="{lines:true}"')
  expect(codeBlock).toContain(':ranges=\'["1","2"]\'')

  const magicMove = await md.renderAsync(`\`\`\`\`md magic-move [server/[id].ts] {at:2}\n${block}\n\`\`\`\``)
  expect(magicMove).toContain('v-bind="{at:2}"')
  expect(magicMove).toContain(':step-ranges=\'[["1","2"]]\'')
})
