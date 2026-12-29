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
