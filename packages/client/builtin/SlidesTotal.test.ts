import { expect, it, vi } from 'vitest'
import { createSSRApp, ref } from 'vue'
import { renderToString } from 'vue/server-renderer'
import SlidesTotal from './SlidesTotal.vue'

vi.mock('../context', () => ({
  useSlideContext: () => {
    const frontmatters = [
      {},
      { excludeFromTotal: false },
      { excludeFromTotal: true },
    ]
    const slides = frontmatters.map(frontmatter => ({
      meta: {
        slide: { frontmatter },
      },
    }))
    return {
      $nav: ref({ slides, total: slides.length }),
    }
  },
}))

it('leaves out slides with excludeFromTotal', async () => {
  const html = await renderToString(createSSRApp(SlidesTotal))
  expect(html).toBe('<span>2</span>')
})
