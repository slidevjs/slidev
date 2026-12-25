import type { Component, RendererElement, RendererNode } from 'vue'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { computed, createRenderer, nextTick, ref, ssrContextKey } from 'vue'
import PrintPage from './print.vue'

const isPrintModeState = ref(true)

vi.mock('floating-vue', () => ({
  recomputeAllPoppers: vi.fn(),
}))

vi.mock('../composables/useNav', () => ({
  useNav: () => ({
    isPrintMode: computed(() => isPrintModeState.value),
  }),
}))

vi.mock('../internals/PrintContainer.vue', () => ({
  default: () => null,
}))

vi.mock('../state', () => ({
  windowSize: {
    width: ref(980),
  },
}))

function noop() {}
const renderer = createRenderer<RendererNode, RendererElement>({
  createElement: () => ({}),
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

describe('print page', () => {
  afterEach(() => {
    isPrintModeState.value = true
    vi.unstubAllGlobals()
  })

  it('toggles the html print class based on isPrintMode.value', async () => {
    const add = vi.fn()
    const remove = vi.fn()
    vi.stubGlobal('document', {
      body: {
        parentNode: {
          classList: { add, remove },
        },
      },
    })

    const app = renderer.createApp({
      ...PrintPage,
      render: () => null,
    } as Component)
    app.provide(ssrContextKey, {
      modules: new Set(),
    })
    app.mount({})

    try {
      expect(add).toHaveBeenCalledWith('print')
      expect(remove).not.toHaveBeenCalled()

      add.mockClear()
      isPrintModeState.value = false
      await nextTick()

      expect(remove).toHaveBeenCalledWith('print')
      expect(add).not.toHaveBeenCalled()
    }
    finally {
      app.unmount()
    }
  })
})
