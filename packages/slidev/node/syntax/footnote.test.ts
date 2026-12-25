import type MagicString from 'magic-string-stack'
import { comarkMarkdownPlugin } from '@slidev/addon-comark'
import MarkdownExit from 'markdown-exit'
import { describe, expect, it } from 'vitest'
import { compileTemplate } from 'vue/compiler-sfc'
import { useMarkdownItPlugins } from '.'

function compileSlideTemplate(html: string) {
  return compileTemplate({
    source: `<div>${html}</div>`,
    filename: 'slide.vue',
    id: 'slide',
  })
}

async function renderSlide(markdown: string, extraPlugins: any[] = []) {
  const md = MarkdownExit({ html: true })
  await useMarkdownItPlugins(md, {
    userRoot: process.cwd(),
    data: {
      watchFiles: {},
      slides: [
        {
          index: 0,
          source: { filepath: 'slides.md' },
        },
      ],
      config: {},
      features: {},
    },
    utils: {
      shikiOptions: { theme: 'nord' },
    },
  } as any, new Map<string, MagicString>(), [], extraPlugins)

  return await md.renderAsync(markdown, { id: 'slides.md__slidev_1.md' })
}

describe('footnote v-click support (#2641)', () => {
  it('moves explicit v-click from a footnote-only wrapper onto the footnote item', async () => {
    const html = await renderSlide(`
<v-click at="1">

Claim with a footnote[^1]

</v-click>

<div v-click="1">

[^1]: associated footnote

</div>
`)

    expect(html).toContain('<li id="fn1" class="footnote-item" v-click="1">')
    expect(html).not.toContain('<div v-click="1">')
    expect(compileSlideTemplate(html).errors).toEqual([])
  })

  it('preserves modifiers and strips unrelated wrapper attributes', async () => {
    const html = await renderSlide(`
First[^a], second[^b], third[^c]

<section class="note" v-click.hide.display-none="2" data-extra="1">

[^a]: hidden at click 2

</section>

<div v-click-hide="3">

[^b]: also hidden at click 3

</div>

<div v-click='[1, 2]'>

[^c]: visible on range

</div>
`)

    expect(html).toContain('<li id="fn1" class="footnote-item" v-click.hide.display-none="2">')
    expect(html).toContain('<li id="fn2" class="footnote-item" v-click-hide="3">')
    expect(html).toContain('<li id="fn3" class="footnote-item" v-click=\'[1, 2]\'>')
    expect(html).not.toContain('class="note"')
    expect(html).not.toContain('data-extra')
    expect(compileSlideTemplate(html).errors).toEqual([])
  })

  it('handles multiple footnotes in one wrapper and separate nested wrappers', async () => {
    const html = await renderSlide(`
One[^1], two[^2], three[^3], four[^4]

<div v-click="1">

[^1]: first

[^2]: second

<div v-click="2">

[^3]: third

</div>

</div>

<div v-click>

[^4]: fourth

</div>
`)

    expect(html).toContain('<li id="fn1" class="footnote-item" v-click="1">')
    expect(html).toContain('<li id="fn2" class="footnote-item" v-click="1">')
    expect(html).toContain('<li id="fn3" class="footnote-item" v-click="2">')
    expect(html).toContain('<li id="fn4" class="footnote-item" v-click>')
    expect(html).not.toContain('<div v-click')
    expect(compileSlideTemplate(html).errors).toEqual([])
  })

  it('chains bare v-click across multiple footnotes in one footnote-only wrapper', async () => {
    const html = await renderSlide(`
One[^1], two[^2]

<div v-click.display-none>

[^1]: first

[^2]: second

</div>
`)

    expect(html).toContain('<li id="fn1" class="footnote-item" v-click.display-none>')
    expect(html).toContain('<li id="fn2" class="footnote-item" v-after.display-none>')
    expect(html).not.toContain('<div v-click')
    expect(compileSlideTemplate(html).errors).toEqual([])
  })

  it('keeps wrapper markup for mixed content and skips duplicating bare v-click', async () => {
    const html = await renderSlide(`
First[^1], second[^2]

<div v-click="1">

Visible at click 1

[^1]: also at click 1

</div>

<div v-click>

Bare wrapper text

[^2]: should not double-register bare v-click

</div>
`)

    expect(html).toContain('<div v-click="1">')
    expect(html).toContain('<p>Visible at click 1</p>')
    expect(html).toContain('<li id="fn1" class="footnote-item" v-click="1">')
    expect(html).toContain('<div v-click>')
    expect(html).toContain('<li id="fn2" class="footnote-item"><p>should not double-register bare v-click')
    expect(compileSlideTemplate(html).errors).toEqual([])
  })

  it('ignores non-directive attributes and leaves plain footnotes untouched', async () => {
    const html = await renderSlide(`
Plain[^1] and attr[^2]

[^1]: plain footnote

<div data-v-click="1" title="v-click=1">

[^2]: not a directive

</div>
`)

    expect(html).toContain('<li id="fn1" class="footnote-item"><p>plain footnote')
    expect(html).toContain('<li id="fn2" class="footnote-item"><p>not a directive')
    expect(html).toContain('<div data-v-click="1" title="v-click=1">')
  })

  it('works with Comark enabled', async () => {
    const html = await renderSlide(`
<v-click at="1">

Claim with a footnote[^note]

</v-click>

<div v-click="1">

[^note]: comark footnote

</div>
`, [comarkMarkdownPlugin])

    expect(html).toContain('<sup class="footnote-ref"><a href="#fn1" id="fnref1">[1]</a></sup>')
    expect(html).toContain('<li id="fn1" class="footnote-item" v-click="1">')
    expect(html).not.toContain('<div v-click="1">')
    expect(compileSlideTemplate(html).errors).toEqual([])
  })
})
