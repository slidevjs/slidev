import type { ShikiTransformer } from 'shiki'
import { createTwoslashShikiHook } from '@slidev/addon-twoslash'
import MarkdownExit from 'markdown-exit'
import * as shiki from 'shiki'
import { describe, expect, it, vi } from 'vitest'
import MarkdownItShiki from './shiki'

function createOptions(shikiOptions: Record<string, any> = { theme: 'nord' }, shikiOverride: Record<string, any> = {}) {
  return {
    data: { config: {} },
    mode: 'dev',
    utils: {
      shiki: {
        ...shiki,
        ...shikiOverride,
      },
      shikiOptions,
    },
  } as any
}

describe('markdownItShiki', () => {
  it('highlights code with a single theme, adds slidev-code class, and strips tabindex', async () => {
    const md = MarkdownExit({ html: true })
    md.use(await MarkdownItShiki(createOptions({ theme: 'nord' })))

    const html = await md.renderAsync('```ts\nconst x = 1\n```')
    expect(html).toContain('class="shiki nord slidev-code"')
    expect(html).toContain('<code class="language-ts">')
    expect(html).not.toContain('tabindex')
  })

  it('supports dual light/dark themes with defaultColor', async () => {
    const md = MarkdownExit({ html: true })
    md.use(await MarkdownItShiki(createOptions({
      themes: {
        dark: 'vitesse-dark',
        light: 'vitesse-light',
      },
      defaultColor: false,
    })))

    const html = await md.renderAsync('```ts\nconst x = 1\n```')
    expect(html).toContain('shiki-themes')
    expect(html).toContain('vitesse-dark')
    expect(html).toContain('vitesse-light')
    expect(html).toContain('--shiki-dark')
    expect(html).toContain('--shiki-light')
  })

  it('passes meta.__raw, parseMetaString results, and applies user + dynamic transformers in order', async () => {
    const order: string[] = []
    let capturedMeta: Record<string, any> | undefined

    const userTransformer: ShikiTransformer = {
      name: 'user-transformer',
      pre(pre) {
        order.push('user')
        capturedMeta = this.options.meta
        pre.properties['data-user'] = 'yes'
      },
    }

    const dynamicTransformer: ShikiTransformer = {
      name: 'dynamic-transformer',
      pre(pre) {
        order.push('dynamic')
        pre.properties['data-dynamic'] = 'yes'
      },
    }

    const md = MarkdownExit({ html: true })
    md.use(await MarkdownItShiki(
      createOptions({
        theme: 'nord',
        transformers: [userTransformer],
        parseMetaString: (metaString: string, _code: string, lang: string) => ({ parsed: `${lang}:${metaString}` }),
      }),
      [
        (_opts, ctx) => {
          expect(ctx.raw).toBe('{1} title="demo"')
          return [dynamicTransformer]
        },
      ],
    ))

    const html = await md.renderAsync('```ts {1} title="demo"\nconst x = 1\n```')
    expect(order).toEqual(['user', 'dynamic'])
    expect(capturedMeta).toMatchObject({
      __raw: '{1} title="demo"',
      parsed: 'ts:{1} title="demo"',
    })
    expect(html).toContain('data-user="yes"')
    expect(html).toContain('data-dynamic="yes"')
    expect(html).toContain('slidev-code')
    expect(html).toContain('<code class="language-ts">')
  })

  it('falls back to text (or custom fallbackLanguage) for unknown languages', async () => {
    const mdDefault = MarkdownExit({ html: true })
    mdDefault.use(await MarkdownItShiki(createOptions({ theme: 'nord' })))

    const defaultHtml = await mdDefault.renderAsync('```not-a-real-lang\nhello world\n```')
    expect(defaultHtml).toContain('slidev-code')
    expect(defaultHtml).toContain('<code class="language-text">')
    expect(defaultHtml).toContain('hello world')

    const mdCustom = MarkdownExit({ html: true })
    mdCustom.use(await MarkdownItShiki(createOptions({ theme: 'nord', fallbackLanguage: 'js' })))

    const customHtml = await mdCustom.renderAsync('```not-a-real-lang\nconst a = 1\n```')
    expect(customHtml).toContain('<code class="language-js">')
  })

  it('rethrows non-language errors without swallowing them', async () => {
    const boom = new Error('transformer failure')
    const md = MarkdownExit({ html: true })
    md.use(await MarkdownItShiki(createOptions(
      { theme: 'nord' },
      {
        codeToHtml: vi.fn().mockRejectedValue(boom),
      },
    )))

    await expect(md.renderAsync('```ts\nconst x = 1\n```')).rejects.toThrow('transformer failure')
  })

  it('trims a single trailing newline by default and respects trimEndingNewline: false', async () => {
    const captured: string[] = []
    const spy = vi.fn(async (code: string, opts: any) => {
      captured.push(code)
      return shiki.codeToHtml(code, opts)
    })

    const mdTrim = MarkdownExit({ html: true })
    mdTrim.use(await MarkdownItShiki(createOptions({ theme: 'nord' }, { codeToHtml: spy })))
    await mdTrim.renderAsync('```ts\nconst a = 1\n```')

    const mdKeep = MarkdownExit({ html: true })
    mdKeep.use(await MarkdownItShiki(createOptions({ theme: 'nord', trimEndingNewline: false }, { codeToHtml: spy })))
    await mdKeep.renderAsync('```ts\nconst a = 1\n```')

    expect(captured).toEqual(['const a = 1', 'const a = 1\n'])
  })

  it('uses defaultLanguage when fenced code block has no language', async () => {
    const md = MarkdownExit({ html: true })
    md.use(await MarkdownItShiki(createOptions({ theme: 'nord', defaultLanguage: 'js' })))

    const html = await md.renderAsync('```\nconst a = 1\n```')
    expect(html).toContain('<code class="language-js">')
    expect(html).toContain('const')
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
})
