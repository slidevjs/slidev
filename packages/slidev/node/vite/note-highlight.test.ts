import MarkdownExit from 'markdown-exit'
import * as shiki from 'shiki'
import { describe, expect, it } from 'vitest'
import { createNoteHighlight } from './note-highlight'

const defaultShikiOptions = {
  themes: {
    dark: 'vitesse-dark',
    light: 'vitesse-light',
  },
  defaultColor: false,
} as any

function stubHighlighter() {
  return {
    async codeToHtml(code: string, options: Record<string, any>) {
      return `<pre class="shiki" data-lang="${options.lang}" data-light="${options.themes?.light ?? ''}" data-dark="${options.themes?.dark ?? ''}" data-theme="${options.theme ?? ''}">${code}</pre>`
    },
  }
}

describe('createNoteHighlight', () => {
  it('passes code (trimming trailing newline), language, and shikiOptions to Shiki', async () => {
    const highlight = createNoteHighlight(stubHighlighter() as any, defaultShikiOptions)
    const html = await highlight('const x = 1\n', 'ts')
    expect(html).toContain('data-lang="ts"')
    expect(html).toContain('data-light="vitesse-light"')
    expect(html).toContain('data-dark="vitesse-dark"')
    expect(html).toContain('>const x = 1</pre>')

    const customHighlight = createNoteHighlight(stubHighlighter() as any, { theme: 'nord' } as any)
    expect(await customHighlight('body {}', 'css')).toContain('data-theme="nord"')
  })

  it('falls back to an escaped code block without a language or highlighter', async () => {
    const highlight = createNoteHighlight(stubHighlighter() as any, defaultShikiOptions)
    expect(await highlight('<script>"&\'</script>\n', '')).toBe('<pre><code>&lt;script&gt;&quot;&amp;&#39;&lt;/script&gt;</code></pre>')

    const noHighlighter = createNoteHighlight()
    expect(await noHighlighter('const a = 1 < 2', 'ts')).toBe('<pre><code class="language-ts">const a = 1 &lt; 2</code></pre>')
  })

  it('escapes both code and lang when highlighting throws', async () => {
    const highlight = createNoteHighlight({
      async codeToHtml() {
        throw new Error('unknown language')
      },
    } as any, defaultShikiOptions)

    expect(await highlight('<b>x</b>', 'unknown')).toBe(
      '<pre><code class="language-unknown">&lt;b&gt;x&lt;/b&gt;</code></pre>',
    )

    const xssHtml = await highlight('<img src=x onerror=alert(1)>', '"><script>alert(1)</script>')
    expect(xssHtml).toBe(
      '<pre><code class="language-&quot;&gt;&lt;script&gt;alert(1)&lt;/script&gt;">&lt;img src=x onerror=alert(1)&gt;</code></pre>',
    )
    expect(xssHtml).not.toContain('<script>')
  })

  it('highlights fenced code blocks alongside regular markdown and inline code via MarkdownExit', async () => {
    const md = MarkdownExit({
      html: true,
      highlight: createNoteHighlight(shiki, defaultShikiOptions),
    })

    const html = await md.renderAsync([
      '## Talking points',
      '',
      '- Use `const x = 1` inline',
      '- Mention **performance**',
      '',
      '```ts',
      'const greeting: string = "hello"',
      '```',
      '',
      '```"onload="alert(1)',
      '<span>raw</span>',
      '```',
    ].join('\n'))

    expect(html).toContain('<h2>Talking points</h2>')
    expect(html).toContain('<code>const x = 1</code>')
    expect(html).toContain('<strong>performance</strong>')
    expect(html).toContain('<pre class="shiki')
    expect(html).toContain('--shiki-light:')
    expect(html).toContain('--shiki-dark:')
    expect(html).toContain('class="language-&quot;onload=&quot;alert(1)"')
    expect(html).toContain('&lt;span&gt;raw&lt;/span&gt;')
    expect(html).not.toContain('"onload="alert(1)"')
  })
})
