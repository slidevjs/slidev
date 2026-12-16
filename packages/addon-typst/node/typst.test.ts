import type { CodeblockTransformContext, ResolvedSlidevOptions } from '@slidev/types'
import type { TypstCompilerLike } from './typst'
import { NodeCompiler } from '@myriaddreamin/typst-ts-node-compiler'
import MarkdownExit from 'markdown-exit'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { compileTemplate } from 'vue/compiler-sfc'
import { setupTransformers, typstCodeblockTransformer } from './index'
import MarkdownItTypstMath, {
  detectMathMLSupport,
  renderTypstCodeblock,
  resolveTypstMathCss,
} from './typst'

function compileSlideTemplate(html: string) {
  return compileTemplate({
    source: `<div>${html}</div>`,
    filename: 'slide.vue',
    id: 'slide',
  })
}

function createMockMathMLCompiler(): TypstCompilerLike {
  return {
    tryHtml({ mainFileContent }) {
      const display = mainFileContent.includes('$ ') && mainFileContent.endsWith(' $')
      const body = mainFileContent.includes('&=')
        ? '<math display="block"><mtable class="multiline-equation aligned"><mtr><mtd><mi>a</mi></mtd></mtr><mtr><mtd><mi>c</mi></mtd></mtr></mtable></math>'
        : display
          ? '<math display="block"><mi>x</mi><mo>=</mo><mn>1</mn></math>'
          : '<math><msup><mi>a</mi><mn>2</mn></msup><mo>+</mo><msup><mi>b</mi><mn>2</mn></msup></math>'
      return {
        hasError: () => false,
        takeError: () => null,
        result: {
          body: () => `<div>${body}</div>`,
          html: () => `<html><head><style>mtable.multiline-equation { width: 100%; } mfrac { padding: 0; }</style></head><body>${body}</body></html>`,
        },
      }
    },
  }
}

let realCompiler: TypstCompilerLike

beforeAll(() => {
  realCompiler = NodeCompiler.create() as unknown as TypstCompilerLike
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('real @myriaddreamin/typst-ts-node-compiler rendering', () => {
  it('renders inline and display math to valid Vue templates with currentColor on SVG fallback', async () => {
    const md = MarkdownExit({ html: true })
    md.use(MarkdownItTypstMath, realCompiler)

    const inlineHtml = await md.renderAsync('Pythagorean theorem: $a^2 + b^2 = c^2$ here')
    expect(inlineHtml).toContain('Pythagorean theorem: ')
    expect(inlineHtml).toContain(' here')
    if (detectMathMLSupport(realCompiler)) {
      expect(inlineHtml).toContain('<math>')
      expect(inlineHtml).not.toContain('display="block"')
    }
    else {
      expect(inlineHtml).toContain('class="slidev-typst-math-svg"')
      expect(inlineHtml).toContain('<svg')
      expect(inlineHtml).toContain('currentColor')
      expect(inlineHtml).not.toContain('#010203')
    }
    expect(compileSlideTemplate(inlineHtml).errors).toEqual([])

    const blockHtml = await md.renderAsync('$$\nsqrt(a/b)\n$$')
    if (detectMathMLSupport(realCompiler)) {
      expect(blockHtml).toContain('<math display="block">')
    }
    else {
      expect(blockHtml).toContain('class="slidev-typst-math-svg-block"')
      expect(blockHtml).toContain('stroke="currentColor"')
      expect(blockHtml).toContain('fill="currentColor"')
    }
    expect(compileSlideTemplate(blockHtml).errors).toEqual([])
  })

  it('keeps $ inside Vue interpolations (#2896)', async () => {
    const md = MarkdownExit({ html: true })
    md.use(MarkdownItTypstMath, realCompiler)

    expect(await md.renderAsync('Slide {{$page}} of {{$nav.total}}')).toBe('<p>Slide {{$page}} of {{$nav.total}}</p>\n')
    expect(await md.renderAsync('It costs $5 on page {{$page}}')).toBe('<p>It costs $5 on page {{$page}}</p>\n')

    const beside = await md.renderAsync('math $x^2$ and {{$page}}')
    expect(beside).toContain('{{$page}}')
    expect(beside).toMatch(/<math|<svg/)
  })

  it('preserves opening $$ line formula content when not a range spec (#2891)', async () => {
    const md = MarkdownExit({ html: true })
    md.use(MarkdownItTypstMath, realCompiler)

    const result = await md.renderAsync('$$ x = 1\n+ 2\n$$')
    expect(result).not.toContain('<TypstBlockWrapper')
    expect(result).not.toContain('slidev-typst-math-error')
    expect(result).toMatch(/<math|<svg/)
  })

  it('does not transform math inside fenced code blocks', async () => {
    const md = MarkdownExit({ html: true })
    md.use(MarkdownItTypstMath, realCompiler)

    const result = await md.renderAsync('```\n$$x^2$$\n```')
    expect(result).toContain('<pre><code>$$x^2$$')
    expect(result).not.toContain('<math')
    expect(result).not.toContain('<svg')
  })

  it('renders fenced typst code blocks with var(...) CSS variable bridge, prelude, and inputs', () => {
    const html = renderTypstCodeblock(
      realCompiler,
      [
        '#html.frame(rect(',
        '  fill: var(slidev-theme-primary),',
        '  stroke: var(--slidev-border),',
        '  width: 20pt,',
        '  height: 10pt,',
        '))',
        '#my-label(sys.inputs.at("tag", default: "ok"))',
      ].join('\n'),
      {
        prelude: '#let my-label(v) = [Tag: #v]',
        inputs: { tag: 'slidev' },
      },
    )

    expect(html).toContain('class="slidev-typst-doc"')
    expect(html).toContain('<svg')
    expect(html).toContain('"var(--slidev-theme-primary)"')
    expect(html).toContain('"var(--slidev-border)"')
    expect(html).toContain('Tag: slidev')
    expect(compileSlideTemplate(html).errors).toEqual([])
  })

  it('emits an escaped error placeholder for invalid math and invalid blocks (#2908)', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const md = MarkdownExit({ html: true })
    md.use(MarkdownItTypstMath, realCompiler)

    const badMath = await md.renderAsync('$integral_0^infty {{x}} <tag>$')
    expect(badMath).toContain('slidev-typst-math-error')
    expect(badMath).toContain('&lbrace;&lbrace;x}} &lt;tag&gt;')
    expect(badMath).not.toContain('{{x}}')
    const compiledMath = compileSlideTemplate(badMath)
    expect(compiledMath.errors).toEqual([])
    expect(compiledMath.code).not.toContain('_ctx.x')

    const badBlock = renderTypstCodeblock(realCompiler, '#unknown_fn("{{oops}}")')
    expect(badBlock).toContain('slidev-typst-math-error')
    expect(badBlock).not.toContain('{{oops}}')
    expect(compileSlideTemplate(badBlock).errors).toEqual([])
    expect(warn).toHaveBeenCalledTimes(2)
  })
})

describe('native MathML path (Typst >=0.15)', () => {
  it('auto-detects MathML support, wraps ranged blocks in TypstBlockWrapper, and resolves MathML CSS', async () => {
    const mathMLCompiler = createMockMathMLCompiler()
    expect(detectMathMLSupport(mathMLCompiler)).toBe(true)

    const md = MarkdownExit({ html: true })
    md.use(MarkdownItTypstMath, mathMLCompiler)

    const inline = await md.renderAsync('$a^2 + b^2$')
    expect(inline).toContain('<math><msup><mi>a</mi><mn>2</mn></msup>')
    expect(inline).not.toContain('<TypstBlockWrapper')

    const ranged = await md.renderAsync('$$ {1|2} {at: 2}\na &= b \\\nc &= d\n$$')
    expect(ranged).toContain('<TypstBlockWrapper v-bind="{at: 2}" :ranges=\'["1","2"]\'>')
    expect(ranged).toContain('multiline-equation')

    const rawCss = resolveTypstMathCss(mathMLCompiler)
    expect(rawCss).toContain('mtable.multiline-equation')

    const withFontCss = resolveTypstMathCss(mathMLCompiler, ['"STIX Two Math"', 'math'])
    expect(withFontCss).toContain('mtable.multiline-equation')
    expect(withFontCss).toContain('.slidev-layout math { font-family: "STIX Two Math", math; }')
  })
})

describe('setupTransformers math gating & ```typst coexistence', () => {
  function makeSlidevOptions(math: 'katex' | 'typst' | false, typst: boolean | null = null) {
    return {
      roots: [],
      setupRoots: [],
      data: {
        headmatter: {},
        config: {
          math,
          typst,
          fonts: { math: [] },
        },
      },
      utils: {},
    } as unknown as ResolvedSlidevOptions
  }

  function makeCodeblockCtx(info: string, code: string, options: ResolvedSlidevOptions) {
    return { info, code, options } as CodeblockTransformContext
  }

  it('renders fenced ```typst blocks under math: katex, typst, and false while gating $...$ strictly on math: typst', async () => {
    const transformers = await setupTransformers()

    for (const mode of ['katex', 'typst', false] as const) {
      const options = makeSlidevOptions(mode)
      const block = await typstCodeblockTransformer(makeCodeblockCtx(
        'typst',
        '#html.frame(rect(width: 10pt, height: 10pt))',
        options,
      ))
      expect(block).toContain('class="slidev-typst-doc"')
      expect(block).toContain('<svg')

      const md = MarkdownExit({ html: true })
      for (const plugin of transformers.markdown ?? []) {
        if (plugin)
          await plugin(md, options, { target: 'slide' })
      }
      const html = await md.renderAsync('Inline $a^2 + b^2$')
      if (mode === 'typst') {
        expect(html).toMatch(/<math|<svg/)
      }
      else {
        expect(html).toContain('$a^2 + b^2$')
        expect(html).not.toMatch(/<math|<svg/)
      }
    }

    // typst: false disables fenced ```typst rendering
    expect(await typstCodeblockTransformer(makeCodeblockCtx(
      'typst',
      '#rect()',
      makeSlidevOptions('typst', false),
    ))).toBeUndefined()
  })
})
