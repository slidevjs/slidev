import { afterEach, describe, expect, it, vi } from 'vitest'
import { createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'
import Draggable from './Draggable.vue'

const useLocalStorageMock = vi.hoisted(() => vi.fn())

vi.mock('@vueuse/core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@vueuse/core')>()
  const { ref } = await import('vue')
  return {
    ...actual,
    useLocalStorage: (...args: any[]) => {
      useLocalStorageMock(...args)
      return ref(args[1])
    },
    useDraggable: () => ({
      style: ref('left:8px;top:8px;'),
    }),
  }
})

describe('draggable', () => {
  afterEach(() => {
    useLocalStorageMock.mockClear()
  })

  it('disables cross-tab storage listening when storageKey is provided', async () => {
    const html = await renderToString(createSSRApp(Draggable, {
      storageKey: 'slidev-drawing-pos',
      initial: { x: 8, y: 8 },
    }))

    expect(html).toContain('left:8px;top:8px;')
    expect(useLocalStorageMock).toHaveBeenCalledTimes(1)
    expect(useLocalStorageMock).toHaveBeenCalledWith(
      'slidev-drawing-pos',
      { x: 8, y: 8 },
      { listenToStorageChanges: false },
    )
  })

  it('does not use localStorage when storageKey is omitted', async () => {
    await renderToString(createSSRApp(Draggable, {
      initial: { x: 12, y: 24 },
    }))

    expect(useLocalStorageMock).not.toHaveBeenCalled()
  })
})
