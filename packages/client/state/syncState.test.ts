import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'

interface TestState {
  1?: string
  2?: string
}

async function setup(hasServer: boolean, initialStorage: Record<string, string> = {}) {
  const store = new Map(Object.entries(initialStorage))
  const storageListeners: Array<(event: Partial<StorageEvent>) => void> = []

  const localStorage = {
    getItem: vi.fn((key: string) => store.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => {
      store.set(key, value)
    }),
  }

  const windowMock = {
    localStorage,
    addEventListener: vi.fn((type: string, fn: (event: Partial<StorageEvent>) => void) => {
      if (type === 'storage')
        storageListeners.push(fn)
    }),
  }

  const channels: MockBroadcastChannel[] = []
  class MockBroadcastChannel {
    name: string
    postMessage = vi.fn()
    close = vi.fn()
    addEventListener = vi.fn()

    constructor(name: string) {
      this.name = name
      channels.push(this)
    }
  }

  vi.stubGlobal('__SLIDEV_HAS_SERVER__', hasServer)
  vi.stubGlobal('window', windowMock)
  vi.stubGlobal('BroadcastChannel', MockBroadcastChannel)

  const mod = await import('./syncState')
  return {
    ...mod,
    localStorage,
    storageListeners,
    windowMock,
    channels,
  }
}

async function flush() {
  await nextTick()
  vi.runAllTimers()
}

describe('createSyncState', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.runAllTimers()
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it.each([true, false])('skips builtinSync in server mode (persist: %s)', async (persist) => {
    const { createSyncState, localStorage, windowMock, channels } = await setup(true, {
      'slidev - drawings': JSON.stringify({ 1: '<path d="M0 0"/>' }),
    })

    const { init, patch, state } = createSyncState<TestState>({}, {}, persist)
    init('slidev - drawings')
    patch(1, '<path d="M1 1"/>')
    await flush()

    expect(state[1]).toBe('<path d="M1 1"/>')
    expect(localStorage.getItem).not.toHaveBeenCalled()
    expect(localStorage.setItem).not.toHaveBeenCalled()
    expect(windowMock.addEventListener).not.toHaveBeenCalled()
    expect(channels).toHaveLength(0)
  })

  it('hydrates and persists via localStorage in static builds when persist is true', async () => {
    const { createSyncState, localStorage, storageListeners } = await setup(false, {
      'slidev - drawings': JSON.stringify({ 1: '<path d="M0 0"/>' }),
    })

    const { init, patch, state } = createSyncState<TestState>({}, {}, true)
    init('slidev - drawings')
    await flush()

    expect(localStorage.getItem).toHaveBeenCalledWith('slidev - drawings')
    expect(state[1]).toBe('<path d="M0 0"/>')
    expect(localStorage.setItem).not.toHaveBeenCalled()

    patch(2, '<path d="M2 2"/>')
    await flush()

    expect(localStorage.setItem).toHaveBeenCalledTimes(1)
    expect(localStorage.setItem).toHaveBeenCalledWith(
      'slidev - drawings',
      JSON.stringify({ 1: '<path d="M0 0"/>', 2: '<path d="M2 2"/>' }),
    )

    localStorage.setItem.mockClear()
    expect(storageListeners).toHaveLength(1)
    storageListeners[0]({
      key: 'slidev - drawings',
      newValue: JSON.stringify({ 1: '<path d="M9 9"/>' }),
    })
    await flush()

    expect(state[1]).toBe('<path d="M9 9"/>')
    expect(localStorage.setItem).not.toHaveBeenCalled()
  })

  it('syncs via BroadcastChannel in static builds when persist is false', async () => {
    const { createSyncState, localStorage, channels } = await setup(false)

    const { init, patch } = createSyncState<TestState>({}, {}, false)
    init('slidev - shared')
    patch(1, 'hello')
    await flush()

    expect(channels).toHaveLength(1)
    expect(channels[0].name).toBe('slidev - shared')
    expect(channels[0].postMessage).toHaveBeenCalledWith({ 1: 'hello' })
    expect(localStorage.setItem).not.toHaveBeenCalled()
  })

  it('still invokes custom sync providers registered via addSyncMethod in server mode', async () => {
    const { addSyncMethod, createSyncState } = await setup(true)
    const customWrite = vi.fn()
    addSyncMethod({
      init: vi.fn(() => customWrite),
    })

    const { init, patch } = createSyncState<TestState>({}, {}, true)
    init('slidev - drawings')
    patch(1, '<path d="M3 3"/>')
    await flush()

    expect(customWrite).toHaveBeenCalledWith({ 1: '<path d="M3 3"/>' }, false)
  })

  it('returns an unsubscribe function from onPatch', async () => {
    const { createSyncState } = await setup(true)
    const { init, onPatch, onUpdate } = createSyncState<TestState>({}, {}, false)
    init('slidev - drawings')

    const listenerA = vi.fn()
    const listenerB = vi.fn()
    const stopA = onPatch(listenerA)
    onPatch(listenerB)

    onUpdate({ 1: '<path d="M1 1"/>' })
    await flush()
    expect(listenerA).toHaveBeenCalledTimes(1)
    expect(listenerB).toHaveBeenCalledTimes(1)

    // Calling unsubscribe multiple times is idempotent and leaves other listeners intact
    stopA()
    stopA()

    onUpdate({ 1: '<path d="M2 2"/>' })
    await flush()
    expect(listenerA).toHaveBeenCalledTimes(1)
    expect(listenerB).toHaveBeenCalledTimes(2)
  })
})
