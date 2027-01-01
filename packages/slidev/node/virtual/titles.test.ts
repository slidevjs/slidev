import type { ResolvedSlidevOptions } from '@slidev/types'
import { parseSync } from '@slidev/parser'
import MarkdownExit from 'markdown-exit'
import { describe, expect, it } from 'vitest'
import { templateTitleRendererMd } from './titles'

async function renderTitles(...slides: string[]) {
  const data = parseSync(slides.join('\n\n---\n\n'), 'slides.md')
  const content = await templateTitleRendererMd.getContent.call({} as any, { data } as unknown as ResolvedSlidevOptions)
  const html = MarkdownExit({ html: true }).render(content)
  return Array.from(html.matchAll(/<template [^>]*>([\s\S]*?)<\/template>/g), match => match[1].trim())
}

describe('templateTitleRendererMd', () => {
  it('renders titles that start like a list or a quote as text', async () => {
    expect(await renderTitles(
      '# 1. Introduction',
      '# 2) Setup',
      '# - Dash',
      '# > Quote',
      '# # Hash',
    )).toEqual([
      '<p>1. Introduction</p>',
      '<p>2) Setup</p>',
      '<p>- Dash</p>',
      '<p>&gt; Quote</p>',
      '<p># Hash</p>',
    ])
  })

  it('keeps inline markdown in titles', async () => {
    expect(await renderTitles(
      '# **Bold** and `code`',
      '# *1.* Emphasis',
      '# 1\\. Escaped',
      '# 3.14 is pi',
      '# #1 reason',
    )).toEqual([
      '<p><strong>Bold</strong> and <code>code</code></p>',
      '<p><em>1.</em> Emphasis</p>',
      '<p>1. Escaped</p>',
      '<p>3.14 is pi</p>',
      '<p>#1 reason</p>',
    ])
  })

  it('renders nothing for a slide without a title', async () => {
    expect(await renderTitles('# First', 'No heading here')).toEqual(['<p>First</p>', ''])
  })
})
