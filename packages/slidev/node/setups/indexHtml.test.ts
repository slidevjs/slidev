import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import setupIndexHtml from './indexHtml'

describe('setupIndexHtml', () => {
  it('does not wrap headmatter meta values in literal quotes', async () => {
    const root = fileURLToPath(new URL('.', import.meta.url))
    const html = await setupIndexHtml({
      mode: 'build',
      entry: `${root}slides.md`,
      clientRoot: fileURLToPath(new URL('../../../client', import.meta.url)),
      userRoot: root,
      roots: [],
      base: '/',
      data: {
        config: {
          fonts: { webfonts: [] },
          title: 'Talk',
          titleTemplate: '%s',
        },
        headmatter: {
          info: 'Tips "and" tricks',
          author: 'Jane Doe',
          keywords: ['vue', 'slides'],
        },
        features: {},
        slides: [],
      },
    } as any)

    expect(html).toContain('<meta name="description" content="Tips &quot;and&quot; tricks">')
    expect(html).toContain('<meta name="author" content="Jane Doe">')
    expect(html).toContain('<meta name="keywords" content="vue, slides">')
    expect(html).toContain('<meta property="og:description" content="Tips &quot;and&quot; tricks">')
  })
})
