import { createTwoslashShikiHook } from '@slidev/addon-twoslash'
import MarkdownExit from 'markdown-exit'
import * as shiki from 'shiki'
import { expect, it, vi } from 'vitest'
import MarkdownItShiki from './shiki'

it('shiki integration', async () => {
  const options = {
    data: { config: {} },
    mode: 'dev',
    utils: {
      shiki,
      shikiOptions: { theme: 'nord' },
    },
  } as any

  const plugin = await MarkdownItShiki(options)

  expect(plugin).toBeDefined()
})

it('defers twoslash initialization until a twoslash code block is rendered', async () => {
  const codeToHastSpy = vi.fn(shiki.codeToHast)
  const options = {
    data: {
      config: { twoslash: true },
    },
    mode: 'build',
    utils: {
      shiki: {
        ...shiki,
        codeToHast: codeToHastSpy,
      },
      shikiOptions: { theme: 'nord' },
    },
  } as any

  const md = MarkdownExit({ html: true })
  md.use(await MarkdownItShiki(options, [
    createTwoslashShikiHook(),
  ]))

  const html = await md.renderAsync('```ts\nconst x = 1\n```')
  expect(html).toContain('slidev-code')
  // Twoslash warmup (`codeToHast`) must not run when no code block uses `twoslash`
  expect(codeToHastSpy).not.toHaveBeenCalled()
})
