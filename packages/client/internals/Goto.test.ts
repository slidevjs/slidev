import type { Component, RendererElement, RendererNode } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRenderer, nextTick, ssrContextKey } from 'vue'
import { showGotoDialog } from '../state'
import Goto from './Goto.vue'

const { go } = vi.hoisted(() => ({
  go: vi.fn(),
}))

vi.mock('#slidev/title-renderer', () => ({
  default: () => null,
}))

vi.mock('../composables/useNav', async () => {
  const { ref } = await import('vue')
  const slides = ['Intro', '日本語', '日本の歴史'].map((title, id) => ({
    meta: {
      slide: { id, no: id + 1, title },
    },
  }))
  return {
    useNav: () => ({
      go,
      slides: ref(slides),
    }),
  }
})

vi.mock('../state', async () => {
  const { ref } = await import('vue')
  return {
    activeElement: ref(),
    showGotoDialog: ref(false),
  }
})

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

describe('goto dialog', () => {
  let setup: Record<string, any>
  let app: ReturnType<typeof renderer.createApp>

  function press(key: string, init: Partial<KeyboardEvent> = {}) {
    setup.onKeydown({ key, preventDefault: noop, ...init })
  }

  beforeEach(async () => {
    app = renderer.createApp({
      ...Goto,
      render: (_ctx: any, _cache: any, _props: any, $setup: any) => {
        setup = $setup
        return null
      },
    } as Component)
    app.provide(ssrContextKey, {
      modules: new Set(),
    })
    app.mount({})
    showGotoDialog.value = true
    // Opening the dialog clears the text
    await nextTick()
    setup.text = '日本'
  })

  afterEach(() => {
    app.unmount()
    go.mockClear()
  })

  it('goes to the selected slide on Enter', () => {
    press('ArrowDown')
    press('Enter')

    expect(go).toHaveBeenCalledExactlyOnceWith(3)
    expect(showGotoDialog.value).toBe(false)
  })

  it.each([
    [
      'composing text',
      { isComposing: true },
    ],
    [
      'confirming text in Safari',
      { isComposing: false, keyCode: 229 },
    ],
  ])('leaves the keys to the IME when %s', (_, init) => {
    for (const key of [
      'ArrowDown',
      'ArrowUp',
      'Enter',
      'Escape',
    ])
      press(key, init)

    expect(go).not.toHaveBeenCalled()
    expect(showGotoDialog.value).toBe(true)
    expect(setup.selectedIndex).toBe(0)
    expect(setup.text).toBe('日本')
  })
})
