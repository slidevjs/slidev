import MarkdownExit from 'markdown-exit'
import { describe, expect, it } from 'vitest'
import { comarkMarkdownPlugin, setupTransformers } from '.'

describe('@slidev/addon-comark', () => {
  it('renders Comark inline spans, inline components, and block components on slides', async () => {
    const md = MarkdownExit({ html: true, xhtmlOut: true })
    await comarkMarkdownPlugin(md, {} as any, { target: 'slide' })

    const html = await md.renderAsync([
      'This is [red text]{style="color:red"} and :badge{label="new"}',
      '',
      '::card{title="Demo"}',
      'Body **content**',
      '::',
    ].join('\n'))

    expect(html).toContain('<span style="color:red">red text</span>')
    expect(html).toContain('<badge label="new" />')
    expect(html).toContain('<card title="Demo">')
    expect(html).toContain('<strong>content</strong>')
    expect(html).toContain('</card>')
  })

  it('skips applying Comark to speaker notes (target: "note")', async () => {
    const md = MarkdownExit({ html: true })
    await comarkMarkdownPlugin(md, {} as any, { target: 'note' })

    const html = await md.renderAsync('Keep [literal]{.span} in notes')
    expect(html).not.toContain('<span class="span">')
    expect(html).toContain('[literal]{.span}')
  })

  it('exposes comarkMarkdownPlugin via setupTransformers', async () => {
    const transformers = await setupTransformers()
    expect(transformers.markdown).toEqual([comarkMarkdownPlugin])
  })
})
