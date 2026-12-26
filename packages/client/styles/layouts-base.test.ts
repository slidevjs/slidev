import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

function resolveZoomPadding(zoom: number, baseRem: number) {
  return (baseRem * 16) / Math.max(1, zoom)
}

describe('layouts-base.css zoom padding', () => {
  const css = readFileSync(new URL('./layouts-base.css', import.meta.url), 'utf8')
  const layoutBlock = css.match(/\.slidev-layout\s*\{([\s\S]*?)\r?\n\}/)?.[1] ?? ''

  it('caps .slidev-layout visual padding when slide zoom exceeds 1', () => {
    expect(layoutBlock).not.toMatch(/@apply[^;]+\b(?:px-14|py-10)\b/)
    expect(layoutBlock.replace(/\s+/g, ' ')).toContain(
      'padding: calc(2.5rem / max(1, var(--slidev-slide-zoom-scale, 1))) calc(3.5rem / max(1, var(--slidev-slide-zoom-scale, 1)));',
    )

    // Keep zoom <= 1 unchanged while preventing zoom > 1 from shrinking content width.
    for (const zoom of [0.5, 0.8, 1]) {
      expect(resolveZoomPadding(zoom, 3.5) * zoom).toBeCloseTo(56 * zoom)
      expect(resolveZoomPadding(zoom, 2.5) * zoom).toBeCloseTo(40 * zoom)
    }

    for (const zoom of [2, 2.5, 3, 5]) {
      expect(resolveZoomPadding(zoom, 3.5) * zoom).toBeCloseTo(56)
      expect(resolveZoomPadding(zoom, 2.5) * zoom).toBeCloseTo(40)
    }
  })

  it('keeps the CSS custom property synchronized with SlideWrapper.vue', () => {
    const wrapper = readFileSync(new URL('../internals/SlideWrapper.vue', import.meta.url), 'utf8')
    expect(wrapper).toContain('--slidev-slide-zoom-scale')
  })
})
