import type { CodeblockTransformContext, ResolvedSlidevOptions } from '@slidev/types'
import type { KatexOptions } from 'katex'
import katex from 'katex'
import MarkdownExit from 'markdown-exit'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { compileTemplate } from 'vue/compiler-sfc'
import { katexCodeblockTransformer, setupTransformers } from './index'
import MarkdownItKatex from './katex'

function compileSlideTemplate(html: string) {
  return compileTemplate({
    source: `<div>${html}</div>`,
    filename: 'slide.vue',
    id: 'slide',
  })
}

afterEach(() => {
  vi.restoreAllMocks()
})

it('inline math', async () => {
  const md = MarkdownExit()
  md.use(MarkdownItKatex, {})

  const result = await md.renderAsync('This is $x^2$ inline')
  expect(result).toContain('<span class="katex">')
})

it('block math', async () => {
  const md = MarkdownExit()
  md.use(MarkdownItKatex, {})

  const result = await md.renderAsync('$$ {2,3|4}\nx^2\n$$')

  expect(result).toMatchInlineSnapshot(`
    "<KaTexBlockWrapper  :ranges='["2,3","4"]'><p><span class="katex-display"><span class="katex"><span class="katex-mathml"><math xmlns="http://www.w3.org/1998/Math/MathML" display="block"><semantics><mrow><msup><mi>x</mi><mn>2</mn></msup></mrow><annotation encoding="application/x-tex">x^2
    </annotation></semantics></math></span><span class="katex-html" aria-hidden="true"><span class="katex-base"><span class="katex-strut" style="height:0.8641em;"></span><span class="mord"><span class="mord mathnormal">x</span><span class="msupsub"><span class="vlist-t"><span class="vlist-r"><span class="vlist" style="height:0.8641em;"><span style="top:-3.113em;margin-right:0.05em;"><span class="pstrut" style="height:2.7em;"></span><span class="katex-sizing reset-size6 size3 mtight"><span class="mord mtight">2</span></span></span></span></span></span></span></span></span></span></span></span></p></KaTexBlockWrapper>
    "
  `)
})

it('not transform in code block', async () => {
  const md = MarkdownExit()
  md.use(MarkdownItKatex, {})

  const result = await md.renderAsync('```\n$$x^2$$\n```')

  expect(result).toMatchInlineSnapshot(`
    "<pre><code>$$x^2$$
    </code></pre>
    "
  `)
})

it('keeps $ inside Vue interpolations (#2896)', async () => {
  const md = MarkdownExit()
  md.use(MarkdownItKatex, {})

  expect(await md.renderAsync('Slide {{$page}} of {{$nav.total}}')).toBe('<p>Slide {{$page}} of {{$nav.total}}</p>\n')
  expect(await md.renderAsync('{{$slidev.nav.currentPage}}/{{$slidev.nav.total}}')).toBe('<p>{{$slidev.nav.currentPage}}/{{$slidev.nav.total}}</p>\n')
  expect(await md.renderAsync('It costs $5 on page {{$page}}')).toBe('<p>It costs $5 on page {{$page}}</p>\n')
})

it('still renders inline math next to Vue interpolations', async () => {
  const md = MarkdownExit()
  md.use(MarkdownItKatex, {})

  const beside = await md.renderAsync('math $x^2$ and {{$page}}')
  expect(beside).toContain('<span class="katex">')
  expect(beside).toContain('{{$page}}')

  const braces = await md.renderAsync('$\\frac{{a}+b}{c}$')
  expect(braces).toContain('<span class="katex">')
})

it('preserves LaTeX environment on opening $$ line', async () => {
  const md = MarkdownExit()
  md.use(MarkdownItKatex, {})

  const result = await md.renderAsync('$$\\begin{aligned}\na &= 1 \\\\\nb &= 2\n\\end{aligned}$$')

  expect(result).toContain('<span class="katex-display">')
  expect(result).toContain(':ranges=\'[]\'')
  expect(result).toContain('\\begin{aligned}\na &amp;= 1 \\\\\nb &amp;= 2\n\\end{aligned}')
})

it('preserves formula content on opening $$ line', async () => {
  const md = MarkdownExit()
  md.use(MarkdownItKatex, {})

  const result = await md.renderAsync('$$ x = 1\n+ 2\n$$')

  expect(result).toContain('<span class="katex-display">')
  expect(result).toContain(':ranges=\'[]\'')
  expect(result).toContain('<annotation encoding="application/x-tex">x = 1\n+ 2\n</annotation>')
})

it('preserves LaTeX brace group on opening $$ line', async () => {
  const md = MarkdownExit()
  md.use(MarkdownItKatex, {})

  const result = await md.renderAsync('$$ {x}\n+ y\n$$')

  expect(result).toContain('<span class="katex-display">')
  expect(result).toContain(':ranges=\'[]\'')
  expect(result).toContain('<annotation encoding="application/x-tex">{x}\n+ y\n</annotation>')
})

it('keeps block math range and options info', async () => {
  const md = MarkdownExit()
  md.use(MarkdownItKatex, {})

  const result = await md.renderAsync('$$ {1|3|all} {at: 2}\nx^2\n$$')

  expect(result).toContain('<span class="katex-display">')
  expect(result).toContain(':ranges=\'["1","3","all"]\'')
  expect(result).toContain('v-bind="{at: 2}"')
})

describe('error fallback', () => {
  it('escapes HTML and Vue mustaches in invalid inline math', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const md = MarkdownExit({ html: true })
    md.use(MarkdownItKatex, { strict: false })

    const result = await md.renderAsync([
      '$\\fracc{a<b & "c">d}{e}$',
      '',
      '$\\fracc{{1+}}{2}$',
      '',
      '$\\fracc{{{x}}}{</p><div>}$',
    ].join('\n'))

    expect(result).toContain('\\fracc{a&lt;b &amp; &quot;c&quot;&gt;d}{e}')
    expect(result).toContain('\\fracc&lbrace;&lbrace;1+}}{2}')
    expect(result).toContain('\\fracc&lbrace;&lbrace;{x}}}{&lt;/p&gt;&lt;div&gt;}')
    expect(result).not.toContain('&amp;lbrace;')

    const compiled = compileSlideTemplate(result)
    expect(compiled.errors).toEqual([])
    expect(compiled.code).not.toContain('_ctx.x')
    expect(warn).toHaveBeenCalledTimes(3)
  })

  it('escapes HTML and Vue mustaches in invalid block math and keeps <p> wrapper', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const md = MarkdownExit({ html: true })
    md.use(MarkdownItKatex, { strict: false })

    const result = await md.renderAsync([
      '$$',
      '\\fracc{a<b}{c}',
      '$$',
      '',
      '$$',
      '\\fracc{{1+}}{2}',
      '$$',
    ].join('\n'))

    expect(result).toContain('<KaTexBlockWrapper  :ranges=\'[]\'><p>\\fracc{a&lt;b}{c}\n</p></KaTexBlockWrapper>')
    expect(result).toContain('<KaTexBlockWrapper  :ranges=\'[]\'><p>\\fracc&lbrace;&lbrace;1+}}{2}\n</p></KaTexBlockWrapper>')
    expect(result).not.toContain('&amp;lbrace;')

    const compiled = compileSlideTemplate(result)
    expect(compiled.errors).toEqual([])
    expect(warn).toHaveBeenCalledTimes(2)
  })

  it('warns by default when throwOnError is omitted or true', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})

    const cases: KatexOptions[] = [
      {},
      { strict: false },
      { throwOnError: true },
    ]
    for (const options of cases) {
      warn.mockClear()
      const md = MarkdownExit({ html: true })
      md.use(MarkdownItKatex, options)

      await md.renderAsync('$\\badcmd{x}$\n\n$$\n\\badcmd{y}\n$$')
      expect(warn).toHaveBeenCalledTimes(2)
    }
  })

  it('respects throwOnError: false without warning and produces valid Vue template', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const md = MarkdownExit({ html: true })
    md.use(MarkdownItKatex, { strict: false, throwOnError: false })

    const result = await md.renderAsync('$\\fracc{a<b}{c}$\n\n$$\n\\fracc{{1+}}{2}\n$$')

    expect(warn).not.toHaveBeenCalled()
    expect(result).toContain('class="katex"')
    const compiled = compileSlideTemplate(result)
    expect(compiled.errors).toEqual([])
  })

  it('suppresses warning on unexpected errors when throwOnError is false while still escaping fallback', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.spyOn(katex, 'renderToString').mockImplementationOnce(() => {
      throw new Error('unexpected render failure')
    })

    const md = MarkdownExit({ html: true })
    md.use(MarkdownItKatex, { throwOnError: false })

    const result = await md.renderAsync('$a<b {{x}}$')

    expect(warn).not.toHaveBeenCalled()
    expect(result).toContain('a&lt;b &lbrace;&lbrace;x}}')
    const compiled = compileSlideTemplate(result)
    expect(compiled.errors).toEqual([])
  })
})

describe('options handling', () => {
  it('does not mutate shared or frozen options across inline and block renders', async () => {
    const sharedOptions: KatexOptions = Object.freeze({ strict: false })
    const md = MarkdownExit({ html: true })
    md.use(MarkdownItKatex, sharedOptions)

    const inlineHtml = await md.renderAsync('$x^2$')
    const blockHtml = await md.renderAsync('$$\nx^2\n$$')

    expect(inlineHtml).toContain('class="katex"')
    expect(inlineHtml).not.toContain('katex-display')
    expect(blockHtml).toContain('katex-display')
    expect('displayMode' in sharedOptions).toBe(false)
  })

  it('keeps caller displayMode intact while enforcing inline and block modes', async () => {
    const sharedOptions: KatexOptions = { displayMode: true }
    const md = MarkdownExit({ html: true })
    md.use(MarkdownItKatex, sharedOptions)

    const inlineHtml = await md.renderAsync('$x^2$')
    const blockHtml = await md.renderAsync('$$\nx^2\n$$')

    expect(inlineHtml).not.toContain('katex-display')
    expect(blockHtml).toContain('katex-display')
    expect(sharedOptions.displayMode).toBe(true)
  })

  it('preserves shared macros across expressions', async () => {
    const sharedOptions: KatexOptions = { strict: false, macros: {} }
    const md = MarkdownExit({ html: true })
    md.use(MarkdownItKatex, sharedOptions)

    const result = await md.renderAsync('$\\gdef\\foo{x^2}$\n\n$$\n\\foo\n$$')

    expect(result).toContain('<msup><mi>x</mi><mn>2</mn></msup>')
    expect('displayMode' in sharedOptions).toBe(false)
  })

  it('works when options are omitted', async () => {
    const md = MarkdownExit({ html: true })
    md.use(MarkdownItKatex)

    const result = await md.renderAsync('Inline $x^2$ and block:\n\n$$\ny^2\n$$')
    expect(result).toContain('class="katex"')
    expect(result).toContain('katex-display')
  })
})

describe('fenced ```katex code blocks and math mode gating', () => {
  function makeSlidevOptions(math: 'katex' | 'typst' | false, headmatter: Record<string, unknown> = {}) {
    return {
      roots: [],
      setupRoots: [],
      data: {
        headmatter,
        config: { math },
      },
      utils: {},
    } as unknown as ResolvedSlidevOptions
  }

  function makeCodeblockCtx(info: string, code: string, options: ResolvedSlidevOptions) {
    return { info, code, options } as CodeblockTransformContext
  }

  it('renders fenced ```katex blocks with optional line highlighting and options', async () => {
    const options = makeSlidevOptions('typst')

    const plain = await katexCodeblockTransformer(makeCodeblockCtx('katex', '\\frac{a}{b}', options))
    expect(plain).toContain('<KaTexBlockWrapper  :ranges=\'[]\'>')
    expect(plain).toContain('class="katex-display"')
    expect(compileSlideTemplate(plain!).errors).toEqual([])

    const ranged = await katexCodeblockTransformer(makeCodeblockCtx(
      'katex {1|2|all} {at: 2}',
      '\\begin{aligned}\na &= 1 \\\\\nb &= 2\n\\end{aligned}',
      options,
    ))
    expect(ranged).toContain('<KaTexBlockWrapper v-bind="{at: 2}" :ranges=\'["1","2","all"]\'>')
    expect(ranged).toContain('class="katex-display"')
    expect(compileSlideTemplate(ranged!).errors).toEqual([])

    // Non-katex fences and katex: false are untouched
    expect(await katexCodeblockTransformer(makeCodeblockCtx('typst', '$x$', options))).toBeUndefined()
    expect(await katexCodeblockTransformer(makeCodeblockCtx(
      'katex',
      'x^2',
      makeSlidevOptions('katex', { katex: false }),
    ))).toBeUndefined()
  })

  it('escapes HTML and Vue mustaches on invalid fenced ```katex blocks', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const html = await katexCodeblockTransformer(makeCodeblockCtx(
      'katex',
      '\\badcmd{a<b {{x}}}',
      makeSlidevOptions('typst'),
    ))
    expect(html).toContain('\\badcmd{a&lt;b &lbrace;&lbrace;x}}}')
    expect(compileSlideTemplate(html!).errors).toEqual([])
    expect(warn).toHaveBeenCalledTimes(1)
  })

  it('skips $...$ and $$...$$ markdown parsing when math is typst or false', async () => {
    const transformers = await setupTransformers()
    for (const mode of ['typst', false] as const) {
      const md = MarkdownExit({ html: true })
      for (const plugin of transformers.markdown ?? []) {
        if (plugin)
          await plugin(md, makeSlidevOptions(mode), { target: 'slide' })
      }
      const html = await md.renderAsync('Inline $x^2$\n\n$$\ny^2\n$$')
      expect(html).not.toContain('class="katex"')
      expect(html).toContain('$x^2$')
    }
  })
})
