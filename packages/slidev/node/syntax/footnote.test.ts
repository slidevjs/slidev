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
  it('moves explicit absolute v-click from a bare div wrapper onto the footnote item', async () => {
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

  it('preserves modifiers and keeps non-bare wrappers and extra attributes intact', async () => {
    const html = await renderSlide(`
First[^a], second[^b], third[^c], fourth[^d]

<section class="note" v-click.hide.display-none="2" data-extra="1">

[^a]: hidden at click 2

</section>

<div class="styled" v-click="2">

[^b]: styled div wrapper

</div>

<div v-click-hide="3">

[^c]: also hidden at click 3

</div>

<div v-click='[1, 2]'>

[^d]: visible on range

</div>
`)

    expect(html).toContain('<li id="fn1" class="footnote-item" v-click.hide.display-none="2">')
    expect(html).toContain('<section class="note" v-click.hide.display-none="2" data-extra="1">')
    expect(html).toContain('<li id="fn2" class="footnote-item" v-click="2">')
    expect(html).toContain('<div class="styled" v-click="2">')
    expect(html).toContain('<li id="fn3" class="footnote-item" v-click-hide="3">')
    expect(html).not.toContain('<div v-click-hide="3">')
    expect(html).toContain('<li id="fn4" class="footnote-item" v-click=\'[1, 2]\'>')
    expect(html).not.toContain('<div v-click=\'[1, 2]\'>')
    expect(compileSlideTemplate(html).errors).toEqual([])
  })

  it('handles multiple footnotes in one wrapper and separate nested bare wrappers', async () => {
    const html = await renderSlide(`
One[^1], two[^2], three[^3]

<div v-click="1">

[^1]: first

[^2]: second

<div v-click="2">

[^3]: third

</div>

</div>
`)

    expect(html).toContain('<li id="fn1" class="footnote-item" v-click="1">')
    expect(html).toContain('<li id="fn2" class="footnote-item" v-click="1">')
    expect(html).toContain('<li id="fn3" class="footnote-item" v-click="2">')
    expect(html).not.toContain('<div v-click')
    expect(compileSlideTemplate(html).errors).toEqual([])
  })

  it('ignores bare v-click and relative click offsets', async () => {
    const html = await renderSlide(`
One[^1], two[^2], three[^3], four[^4]

<div v-click>

[^1]: bare click should not be forwarded

</div>

<div v-click="+1">

[^2]: relative positive offset should not be forwarded

</div>

<div v-click="-1">

[^3]: relative negative offset should not be forwarded

</div>

<div v-click="['+1', '+2']">

[^4]: relative range should not be forwarded

</div>
`)

    expect(html).toContain('<li id="fn1" class="footnote-item"><p>bare click should not be forwarded')
    expect(html).toContain('<li id="fn2" class="footnote-item"><p>relative positive offset should not be forwarded')
    expect(html).toContain('<li id="fn3" class="footnote-item"><p>relative negative offset should not be forwarded')
    expect(html).toContain('<li id="fn4" class="footnote-item"><p>relative range should not be forwarded')
    expect(html).toContain('<div v-click>')
    expect(html).toContain('<div v-click="+1">')
    expect(html).toContain('<div v-click="-1">')
    expect(html).toContain('<div v-click="[\'+1\', \'+2\']">')
    expect(compileSlideTemplate(html).errors).toEqual([])
  })

  it('keeps wrapper markup for mixed content and forwards only absolute clicks', async () => {
    const html = await renderSlide(`
First[^1], second[^2], third[^3]

<div v-click="1">

Visible at click 1

[^1]: also at click 1

</div>

<div v-click>

Bare wrapper text

[^2]: should not double-register bare v-click

</div>

<div v-click="+1">

Relative wrapper text

[^3]: should not double-register relative v-click

</div>
`)

    expect(html).toContain('<div v-click="1">')
    expect(html).toContain('<p>Visible at click 1</p>')
    expect(html).toContain('<li id="fn1" class="footnote-item" v-click="1">')
    expect(html).toContain('<div v-click>')
    expect(html).toContain('<li id="fn2" class="footnote-item"><p>should not double-register bare v-click')
    expect(html).toContain('<div v-click="+1">')
    expect(html).toContain('<li id="fn3" class="footnote-item"><p>should not double-register relative v-click')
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
