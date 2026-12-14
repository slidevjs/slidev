import type { ClicksContext, SlideRoute } from '@slidev/types'
import type { RendererElement, RendererNode } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRenderer, createSSRApp, defineComponent, h, ref } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { createClicksContextBase } from '../composables/useClicks'
import { CLICKS_MAX } from '../constants'
import SlideWrapper from './SlideWrapper.vue'

vi.mock('#slidev/global-layers', async () => {
  const { defineComponent } = await import('vue')
  const Empty = defineComponent({
    render: () => null,
  })
  return {
    SlideBottom: Empty,
    SlideTop: Empty,
  }
})

vi.mock('../env', () => ({
  configs: { selectable: true },
}))

function noop() {}
const testRenderer = createRenderer<RendererNode, RendererElement>({
  createElement: () => ({} as RendererElement),
  createText: () => ({}),
  createComment: () => ({}),
  setText: noop,
  setElementText: noop,
  insert: noop,
  remove: noop,
  patchProp: noop,
  parentNode: () => null,
  nextSibling: () => null,
})

const route = {
  no: 4,
  component: defineComponent({
    render: () => h('div', 'Slide body'),
  }),
  meta: {
    slide: {
      frontmatter: {},
    },
  },
} as unknown as SlideRoute

function renderWrapperHtml(clicksContext: ClicksContext) {
  return renderToString(createSSRApp(SlideWrapper, { clicksContext, route }))
}

function mountClicksContext(clicksContext: ClicksContext, registeredMax: number) {
  const host = defineComponent({
    setup() {
      clicksContext.register({} as Element, {
        max: registeredMax,
        delta: registeredMax,
      })
      clicksContext.setup()
      return () => h('div')
    },
  })
  const root = {} as RendererElement
  testRenderer.render(h(host), root)
  return () => testRenderer.render(null, root)
}

describe('slideWrapper data-slidev-clicks', () => {
  beforeEach(() => {
    vi.stubGlobal('__DEV__', false)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('reflects current click count on forward and backward changes', async () => {
    const rawClicks = ref(0)
    const clicksContext = createClicksContextBase(rawClicks)
    const unmount = mountClicksContext(clicksContext, 3)

    try {
      const initial = await renderWrapperHtml(clicksContext)
      expect(initial).toContain('data-slidev-no="4"')
      expect(initial).toContain('data-slidev-clicks="0"')
      expect(initial).toContain('data-slidev-clicks-total="3"')

      rawClicks.value = 2
      expect(await renderWrapperHtml(clicksContext)).toContain('data-slidev-clicks="2"')

      rawClicks.value = 3
      expect(await renderWrapperHtml(clicksContext)).toContain('data-slidev-clicks="3"')

      rawClicks.value = 1
      expect(await renderWrapperHtml(clicksContext)).toContain('data-slidev-clicks="1"')
    }
    finally {
      unmount()
    }
  })

  it('clamps CLICKS_MAX to total clicks and respects clicksStart', async () => {
    const rawClicks = ref(CLICKS_MAX)
    const clicksContext = createClicksContextBase(rawClicks, 1)
    const unmount = mountClicksContext(clicksContext, 4)

    try {
      const html = await renderWrapperHtml(clicksContext)
      expect(html).toContain('data-slidev-clicks="4"')
      expect(html).toContain('data-slidev-clicks-total="4"')

      rawClicks.value = 0
      expect(await renderWrapperHtml(clicksContext)).toContain('data-slidev-clicks="1"')
    }
    finally {
      unmount()
    }
  })
})
