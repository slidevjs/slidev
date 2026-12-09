import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'

interface TestState {
  1?: string
  2?: string
}

function createWindowMock(initialStorage: Record<string, string> = {}) {
  const store = new Map(Object.entries(initialStorage))
  const listeners = new Map<string, Set<(event: any) => void>>()

  const localStorage = {
    getItem: vi.fn((key: string) => store.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => {
      store.set(key, value)
    }),
  }

  const windowMock = {
    localStorage,
    addEventListener: vi.fn((type: string, fn: (event: any) => void) => {
      if (!listeners.has(type))
        listeners.set(type, new Set())
      listeners.get(type)!.add(fn)
    }),
    removeEventListener: vi.fn((type: string, fn: (event: any) => void) => {
      listeners.get(type)?.delete(fn)
    }),
  }

  return {
    localStorage,
    listeners,
    windowMock,
  }
}

function createBroadcastChannelMock() {
  const instances: Array<{
    name: string
    postMessage: ReturnType<typeof vi.fn>
    close: ReturnType<typeof vi.fn>
    addEventListener: ReturnType<typeof vi.fn>
  }> = []

  class MockBroadcastChannel {
    name: string
    postMessage = vi.fn()
    close = vi.fn()
    addEventListener = vi.fn()

    constructor(name: string) {
      this.name = name
      instances.push(this)
    }
  }

  return {
    MockBroadcastChannel,
    instances,
  }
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

  it('does not read or write localStorage when running with a server and persist is true', async () => {
    const { localStorage, windowMock } = createWindowMock({
      'slidev - drawings': JSON.stringify({ 1: '<path d="M0 0"/>' }),
    })
    const { MockBroadcastChannel, instances } = createBroadcastChannelMock()

    vi.stubGlobal('__SLIDEV_HAS_SERVER__', true)
    vi.stubGlobal('window', windowMock)
    vi.stubGlobal('BroadcastChannel', MockBroadcastChannel)

    const { createSyncState } = await import('./syncState')
    const serverState: TestState = {}
    const { init, patch, state } = createSyncState<TestState>(serverState, {}, true)

    init('slidev - drawings')
    patch(1, '<path d="M1 1"/>')
    await nextTick()
    vi.runAllTimers()

    expect(state[1]).toBe('<path d="M1 1"/>')
    expect(localStorage.getItem).not.toHaveBeenCalled()
    expect(localStorage.setItem).not.toHaveBeenCalled()
    expect(windowMock.addEventListener).not.toHaveBeenCalled()
    expect(instances).toHaveLength(0)
  })

  it('does not create BroadcastChannel or touch localStorage when running with a server and persist is false', async () => {
    const { localStorage, windowMock } = createWindowMock()
    const { MockBroadcastChannel, instances } = createBroadcastChannelMock()

    vi.stubGlobal('__SLIDEV_HAS_SERVER__', true)
    vi.stubGlobal('window', windowMock)
    vi.stubGlobal('BroadcastChannel', MockBroadcastChannel)

    const { createSyncState } = await import('./syncState')
    const { init, patch } = createSyncState<TestState>({}, {}, false)

    init('slidev - shared')
    patch(1, 'updated')
    await nextTick()
    vi.runAllTimers()

    expect(instances).toHaveLength(0)
    expect(localStorage.getItem).not.toHaveBeenCalled()
    expect(localStorage.setItem).not.toHaveBeenCalled()
  })

  it('hydrates and persists via localStorage in static builds when persist is true', async () => {
    const { localStorage, listeners, windowMock } = createWindowMock({
      'slidev - drawings': JSON.stringify({ 1: '<path d="M0 0"/>' }),
    })

    vi.stubGlobal('__SLIDEV_HAS_SERVER__', false)
    vi.stubGlobal('window', windowMock)

    const { createSyncState } = await import('./syncState')
    const { init, patch, state } = createSyncState<TestState>({}, {}, true)

    init('slidev - drawings')
    await nextTick()
    vi.runAllTimers()

    expect(localStorage.getItem).toHaveBeenCalledWith('slidev - drawings')
    expect(state[1]).toBe('<path d="M0 0"/>')
    // Hydrating initial state from localStorage sets `updating = true`, so it should not write back.
    expect(localStorage.setItem).not.toHaveBeenCalled()

    patch(2, '<path d="M2 2"/>')
    await nextTick()
    vi.runAllTimers()

    expect(localStorage.setItem).toHaveBeenCalledTimes(1)
    expect(localStorage.setItem).toHaveBeenCalledWith(
      'slidev - drawings',
      JSON.stringify({ 1: '<path d="M0 0"/>', 2: '<path d="M2 2"/>' }),
    )

    // Incoming storage events update state without writing back to localStorage.
    localStorage.setItem.mockClear()
    const storageListeners = Array.from(listeners.get('storage') ?? [])
    expect(storageListeners).toHaveLength(1)
    storageListeners[0]({
      key: 'slidev - drawings',
      newValue: JSON.stringify({ 1: '<path d="M9 9"/>' }),
    })
    await nextTick()
    vi.runAllTimers()

    expect(state[1]).toBe('<path d="M9 9"/>')
    expect(localStorage.setItem).not.toHaveBeenCalled()
  })

  it('syncs via BroadcastChannel in static builds when persist is false', async () => {
    const { localStorage, windowMock } = createWindowMock()
    const { MockBroadcastChannel, instances } = createBroadcastChannelMock()

    vi.stubGlobal('__SLIDEV_HAS_SERVER__', false)
    vi.stubGlobal('window', windowMock)
    vi.stubGlobal('BroadcastChannel', MockBroadcastChannel)

    const { createSyncState } = await import('./syncState')
    const { init, patch } = createSyncState<TestState>({}, {}, false)

    init('slidev - shared')
    patch(1, 'hello')
    await nextTick()
    vi.runAllTimers()

    expect(instances).toHaveLength(1)
    expect(instances[0].name).toBe('slidev - shared')
    expect(instances[0].postMessage).toHaveBeenCalledWith({ 1: 'hello' })
    expect(localStorage.setItem).not.toHaveBeenCalled()
  })

  it('still invokes custom sync providers registered via addSyncMethod in server mode', async () => {
    const { windowMock } = createWindowMock()
    vi.stubGlobal('__SLIDEV_HAS_SERVER__', true)
    vi.stubGlobal('window', windowMock)

    const { addSyncMethod, createSyncState } = await import('./syncState')
    const customWrite = vi.fn()
    addSyncMethod({
      init: vi.fn(() => customWrite),
    })

    const { init, patch } = createSyncState<TestState>({}, {}, true)
    init('slidev - drawings')
    patch(1, '<path d="M3 3"/>')
    await nextTick()
    vi.runAllTimers()

    expect(customWrite).toHaveBeenCalledWith({ 1: '<path d="M3 3"/>' }, false)
  })
})
