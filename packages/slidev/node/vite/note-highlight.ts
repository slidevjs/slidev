import type { ResolvedSlidevUtils } from '@slidev/types'

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

/**
 * Build the async Markdown highlight callback used for presenter notes.
 * Highlights fenced code blocks with Shiki on demand and falls back to an
 * HTML-escaped code block when no language is specified or highlighting fails.
 */
export function createNoteHighlight(
  highlighter?: Pick<ResolvedSlidevUtils['shiki'], 'codeToHtml'>,
  shikiOptions?: ResolvedSlidevUtils['shikiOptions'],
) {
  return async (str: string, lang: string): Promise<string> => {
    const code = str.endsWith('\n')
      ? str.slice(0, -1)
      : str
    if (lang && highlighter && shikiOptions) {
      try {
        return await highlighter.codeToHtml(code, {
          ...shikiOptions,
          lang,
        })
      }
      catch {}
    }
    const cls = lang
      ? ` class="language-${escapeHtml(lang)}"`
      : ''
    return `<pre><code${cls}>${escapeHtml(code)}</code></pre>`
  }
}
