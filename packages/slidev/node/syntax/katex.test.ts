import MarkdownExit from 'markdown-exit'
import { expect, it } from 'vitest'
import MarkdownItKatex from './katex'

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
