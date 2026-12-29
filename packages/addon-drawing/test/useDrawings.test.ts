import type { NavOperations, ShortcutOptions } from '@slidev/types'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createSSRApp, effectScope, h, onScopeDispose, reactive, ref } from 'vue'
import { renderToString } from 'vue/server-renderer'

interface SetupOptions {
  featureDrawings?: boolean
  presenterOnly?: boolean
  syncAll?: boolean
  isPresenter?: boolean
  isEmbedded?: boolean
  isPrintMode?: boolean
  initialDrawingEnabled?: boolean
  initialDrawingPinned?: boolean
  initialMounted?: boolean
  initialDrawings?: Record<number, string | undefined>
  initialBrush?: Record<string, any>
}

function createKeydownEvent(code: string) {
  return {
    code,
    ctrlKey: false,
    altKey: false,
    shiftKey: false,
    metaKey: false,
    preventDefault: vi.fn(),
    stopPropagation: vi.fn(),
  }
}

async function setup(options: SetupOptions = {}) {
  const {
    featureDrawings = true,
    presenterOnly = false,
    syncAll = true,
    isPresenter = false,
    isEmbedded = false,
    isPrintMode = false,
    initialDrawingEnabled = false,
    initialDrawingPinned = false,
    initialMounted = true,
    initialDrawings = {},
    initialBrush,
  } = options

  const store = new Map<string, string>()
  if (initialDrawingEnabled)
    store.set('slidev-drawing-enabled', 'true')
  if (initialDrawingPinned)
    store.set('slidev-drawing-pinned', 'true')
  if (initialBrush)
    store.set('slidev-drawing-brush', JSON.stringify(initialBrush))

  const keydownCaptureListeners: Array<(e: ReturnType<typeof createKeydownEvent>) => void> = []
  const keydownListeners: Array<(e: ReturnType<typeof createKeydownEvent>) => void> = []
  const localStorageMock = {
    getItem: vi.fn((key: string) => store.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => {
      store.set(key, value)
    }),
    removeItem: vi.fn((key: string) => {
      store.delete(key)
    }),
  }

  const windowMock = {
    localStorage: localStorageMock,
    addEventListener: vi.fn((type: string, fn: any, capture = false) => {
      if (type === 'keydown')
        (capture ? keydownCaptureListeners : keydownListeners).push(fn)
    }),
    removeEventListener: vi.fn((type: string, fn: any, capture = false) => {
      if (type === 'keydown') {
        const listeners = capture ? keydownCaptureListeners : keydownListeners
        const index = listeners.indexOf(fn)
        if (index !== -1)
          listeners.splice(index, 1)
      }
    }),
  }

  vi.stubGlobal('__SLIDEV_FEATURE_DRAWINGS__', featureDrawings)
  vi.stubGlobal('window', windowMock)
  vi.stubGlobal('localStorage', localStorageMock)

  const currentSlideNo = ref(1)
  const isPresenterRef = ref(isPresenter)
  const isEmbeddedRef = ref(isEmbedded)
  const isPrintModeRef = ref(isPrintMode)
  const isInputtingRef = ref(false)
  const drawingState = reactive<Record<number, string | undefined>>({ ...initialDrawings })
  const patchDrawingState = vi.fn((key: number, value: string | undefined) => {
    drawingState[key] = value
  })
  const patchListeners: Array<(state: Record<number, string | undefined>) => void> = []
  const drauuListeners: Record<string, Array<() => void>> = {}
  const clearSpy = vi.fn()
  const loadSpy = vi.fn()
  let currentDump = ''
  const drauuMock = {
    el: initialMounted
      ? {
          children: [{}],
        }
      : null as { children: unknown[] } | null,
    mounted: initialMounted,
    options: {} as Record<string, any>,
    get mode() {
      return this.options.brush?.mode || 'stylus'
    },
    set mode(v: string) {
      if (this.options.brush)
        this.options.brush.mode = v
    },
    mount: vi.fn(),
    unmount: vi.fn(),
    clear: clearSpy,
    load: loadSpy,
    dump: vi.fn(() => currentDump),
    undo: vi.fn(),
    redo: vi.fn(),
    canUndo: vi.fn(() => false),
    canRedo: vi.fn(() => false),
    on: vi.fn((event: string, fn: () => void) => {
      (drauuListeners[event] ||= []).push(fn)
    }),
  }

  const storageEntries = new Map<string, {
    value: ReturnType<typeof ref>
    initialValue: any
    options?: { listenToStorageChanges?: boolean }
  }>()

  vi.doMock('@vueuse/core', async (importOriginal) => {
    const actual = await importOriginal<typeof import('@vueuse/core')>()
    return {
      ...actual,
      createSharedComposable: <T extends (...args: any[]) => any>(composable: T) => {
        let subscribers = 0
        let state: ReturnType<T> | undefined
        let sharedScope: ReturnType<typeof effectScope> | undefined
        const dispose = () => {
          subscribers -= 1
          if (sharedScope && subscribers <= 0) {
            sharedScope.stop()
            state = undefined
            sharedScope = undefined
          }
        }
        return ((...args: Parameters<T>) => {
          subscribers += 1
          if (!sharedScope) {
            sharedScope = effectScope(true)
            state = sharedScope.run(() => composable(...args))
          }
          onScopeDispose(dispose, true)
          return state
        }) as T
      },
      useLocalStorage: (key: string, initialValue: any, storageOptions?: { listenToStorageChanges?: boolean }) => {
        const stored = store.get(key)
        const stateRef = stored == null
          ? ref(initialValue)
          : typeof initialValue === 'boolean'
            ? ref(stored === 'true')
            : ref(JSON.parse(stored))
        storageEntries.set(key, {
          value: stateRef,
          initialValue,
          options: storageOptions,
        })
        return stateRef
      },
    }
  })

  vi.doMock('drauu', () => ({
    createDrauu: (opts: any) => {
      drauuMock.options = opts
      return drauuMock
    },
  }))

  const navMock = {
    currentSlideNo,
    isPresenter: isPresenterRef,
    isEmbedded: isEmbeddedRef,
    isPrintMode: isPrintModeRef,
    go: vi.fn(),
    goFirst: vi.fn(),
    goLast: vi.fn(),
    next: vi.fn(),
    nextSlide: vi.fn(),
    prev: vi.fn(),
    prevSlide: vi.fn(),
    goLeft: vi.fn(),
    goRight: vi.fn(),
    goUp: vi.fn(),
    goDown: vi.fn(),
    hasGrid: ref(false),
  }

  const configsMock = {
    drawings: {
      enabled: featureDrawings,
      persist: false,
      presenterOnly,
      syncAll,
    },
  }

  vi.doMock('@slidev/client', () => ({
    configs: configsMock,
    slidesTitle: 'Test Deck',
    useNav: () => navMock,
    useSlideContext: () => ({
      $scale: ref(1),
    }),
  }))

  vi.doMock('../../client/env', () => ({
    configs: configsMock,
  }))

  const magicKeys = {
    'escape': ref(false),
    'space': ref(false),
    'shift': ref(false),
    'left': ref(false),
    'right': ref(false),
    'up': ref(false),
    'down': ref(false),
    'enter': ref(false),
    'd': ref(false),
    'g': ref(false),
    'o': ref(false),
    '`': ref(false),
  }

  const stateMock = {
    activeDragElement: ref(null),
    isInputting: isInputtingRef,
    magicKeys,
    showGotoDialog: ref(false),
    showInfoDialog: ref(false),
    showOverview: ref(false),
    toggleOverview: vi.fn(),
  }

  vi.doMock('@slidev/client/state/index.ts', () => stateMock)
  vi.doMock('../../client/state', () => stateMock)

  vi.doMock('../client/state', () => ({
    drawingState,
    initDrawingState: vi.fn(),
    onDrawingUpdate: vi.fn(),
    onPatchDrawingState: (fn: (state: Record<number, string | undefined>) => void) => {
      patchListeners.push(fn)
      return () => {
        const index = patchListeners.indexOf(fn)
        if (index !== -1)
          patchListeners.splice(index, 1)
      }
    },
    patchDrawingState,
  }))

  vi.doMock('../../client/composables/useNav', () => ({
    useNav: () => navMock,
  }))

  vi.doMock('../../client/logic/dark', () => ({
    toggleDark: vi.fn(),
  }))

  vi.doMock('../../client/utils', () => ({
    downloadPDF: vi.fn(),
  }))

  vi.doMock('../../client/logic/overview', () => ({
    currentOverviewPage: ref(1),
    downOverviewPage: vi.fn(),
    nextOverviewPage: vi.fn(),
    prevOverviewPage: vi.fn(),
    upOverviewPage: vi.fn(),
  }))

  const { default: setupAddonRoot } = await import('../setup/root')
  const { default: setupAddonShortcuts } = await import('../setup/shortcuts')

  let capturedContext: NavOperations | undefined
  vi.doMock('#slidev/setups/shortcuts', () => ({
    default: [
      setupAddonShortcuts,
      (ctx: NavOperations, shortcuts: ShortcutOptions[]) => {
        capturedContext = ctx
        return shortcuts
      },
    ],
  }))

  const { useDrawings } = await import('../client/useDrawings')
  const { default: DrawingLayer } = await import('../client/DrawingLayer.vue')
  const { default: setupShortcuts } = await import('../../client/setup/shortcuts')

  // Register the addon provider with @slidev/client (just like app boot does)
  await setupAddonRoot()

  const scope = effectScope()
  const drawings = scope.run(() => useDrawings())!

  return {
    drawings,
    useDrawings,
    DrawingLayer,
    setupShortcuts,
    getShortcutContext: () => capturedContext!,
    scope,
    currentSlideNo,
    isPresenter: isPresenterRef,
    isEmbedded: isEmbeddedRef,
    isPrintMode: isPrintModeRef,
    magicKeys,
    showInfoDialog: stateMock.showInfoDialog,
    showOverview: stateMock.showOverview,
    clearSpy,
    loadSpy,
    drauuMock,
    drawingState,
    patchDrawingState,
    keydownCaptureListeners,
    keydownListeners,
    patchListeners,
    windowMock,
    setDump(value: string) {
      currentDump = value
    },
    emitDrauu(event: string) {
      (drauuListeners[event] || []).forEach(fn => fn())
    },
    emitPatch(state: Record<number, string | undefined>) {
      patchListeners.forEach(fn => fn(state))
    },
    dispatchKeydown(code: string, modifiers: { ctrlKey?: boolean, shiftKey?: boolean } = {}, beforeBubble?: () => void) {
      const event = {
        ...createKeydownEvent(code),
        ...modifiers,
      }
      keydownCaptureListeners.forEach(fn => fn(event))
      beforeBubble?.()
      keydownListeners.forEach(fn => fn(event))
      return event
    },
    getStorageOptions(key: string) {
      return storageEntries.get(key)?.options
    },
    dispatchStorageEvent(key: string, newValue: string | null) {
      if (newValue == null)
        store.delete(key)
      else
        store.set(key, newValue)
      const entry = storageEntries.get(key)
      if (!entry || entry.options?.listenToStorageChanges === false)
        return
      if (newValue == null)
        entry.value.value = entry.initialValue
      else if (typeof entry.initialValue === 'boolean')
        entry.value.value = newValue === 'true'
      else
        entry.value.value = JSON.parse(newValue)
    },
  }
}

describe('useDrawings permissions', () => {
  beforeEach(() => {
    vi.resetModules()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('allows pen when disabled and all inputs when enabled in normal play mode', async () => {
    const { drawings, scope } = await setup({
      featureDrawings: true,
      presenterOnly: false,
      initialDrawingEnabled: false,
    })

    expect(drawings.drawingAllowed.value).toBe(true)
    expect(drawings.drauuOptions.acceptsInputTypes).toEqual(['pen'])

    drawings.drawingEnabled.value = true
    expect(drawings.drauuOptions.acceptsInputTypes).toBeUndefined()

    scope.stop()
  })

  it('blocks all inputs when drawings feature is disabled even with stale localStorage', async () => {
    const { drawings, scope } = await setup({
      featureDrawings: false,
      initialDrawingEnabled: true,
    })

    expect(drawings.drawingEnabled.value).toBe(true)
    expect(drawings.drawingAllowed.value).toBe(false)
    expect(drawings.drauuOptions.acceptsInputTypes).toEqual([])

    scope.stop()
  })

  it('blocks all inputs in play mode when presenterOnly is true and allows them in presenter mode', async () => {
    const { drawings, isPresenter, scope } = await setup({
      featureDrawings: true,
      presenterOnly: true,
      isPresenter: false,
      initialDrawingEnabled: true,
    })

    expect(drawings.drawingAllowed.value).toBe(false)
    expect(drawings.drauuOptions.acceptsInputTypes).toEqual([])

    isPresenter.value = true
    expect(drawings.drawingAllowed.value).toBe(true)
    expect(drawings.drauuOptions.acceptsInputTypes).toBeUndefined()

    drawings.drawingEnabled.value = false
    expect(drawings.drauuOptions.acceptsInputTypes).toEqual(['pen'])

    scope.stop()
  })

  it('blocks all inputs in embedded and print modes', async () => {
    const { drawings, isEmbedded, isPrintMode, scope } = await setup({
      featureDrawings: true,
      isEmbedded: true,
      initialDrawingEnabled: true,
    })

    expect(drawings.drawingAllowed.value).toBe(false)
    expect(drawings.drauuOptions.acceptsInputTypes).toEqual([])

    isEmbedded.value = false
    expect(drawings.drawingAllowed.value).toBe(true)
    expect(drawings.drauuOptions.acceptsInputTypes).toBeUndefined()

    isPrintMode.value = true
    expect(drawings.drawingAllowed.value).toBe(false)
    expect(drawings.drauuOptions.acceptsInputTypes).toEqual([])

    scope.stop()
  })

  it('ignores drawing keydown shortcuts when drawing is disallowed', async () => {
    const { drawings, clearSpy, patchDrawingState, dispatchKeydown, isPresenter, scope } = await setup({
      featureDrawings: true,
      presenterOnly: true,
      isPresenter: false,
      initialDrawingEnabled: true,
    })

    await Promise.resolve()
    clearSpy.mockClear()

    const clearEvent = dispatchKeydown('KeyC')
    expect(clearSpy).not.toHaveBeenCalled()
    expect(patchDrawingState).not.toHaveBeenCalled()
    expect(clearEvent.preventDefault).not.toHaveBeenCalled()
    expect(clearEvent.stopPropagation).not.toHaveBeenCalled()

    const modeEvent = dispatchKeydown('KeyR')
    expect(drawings.drawingMode.value).toBe('stylus')
    expect(modeEvent.preventDefault).not.toHaveBeenCalled()

    const escEvent = dispatchKeydown('Escape')
    expect(drawings.drawingEnabled.value).toBe(true)
    expect(escEvent.preventDefault).not.toHaveBeenCalled()

    // Once in presenter mode, drawing shortcuts become active
    isPresenter.value = true
    const activeModeEvent = dispatchKeydown('KeyR')
    expect(drawings.drawingMode.value).toBe('rectangle')
    expect(activeModeEvent.preventDefault).toHaveBeenCalledTimes(1)
    expect(activeModeEvent.stopPropagation).toHaveBeenCalledTimes(1)

    const activeEscEvent = dispatchKeydown('Escape')
    expect(drawings.drawingEnabled.value).toBe(false)
    expect(activeEscEvent.preventDefault).toHaveBeenCalledTimes(1)

    scope.stop()
  })

  it('leaves drawing shortcuts alone while overview or info is open', async () => {
    const { drawings, clearSpy, drauuMock, dispatchKeydown, showOverview, showInfoDialog, scope } = await setup({
      initialDrawingEnabled: true,
    })

    await Promise.resolve()
    clearSpy.mockClear()

    for (const modal of [showOverview, showInfoDialog]) {
      modal.value = true
      for (const event of [
        dispatchKeydown('Digit2'),
        dispatchKeydown('KeyC'),
        dispatchKeydown('KeyR'),
        dispatchKeydown('KeyZ', { ctrlKey: true }),
        dispatchKeydown('KeyZ', { ctrlKey: true, shiftKey: true }),
        dispatchKeydown('Escape'),
      ]) {
        expect(event.preventDefault).not.toHaveBeenCalled()
        expect(event.stopPropagation).not.toHaveBeenCalled()
      }
      expect(drawings.brush.value.color).toBe(drawings.brushColors[0])
      expect(drawings.drawingMode.value).toBe('stylus')
      expect(drawings.drawingEnabled.value).toBe(true)
      expect(clearSpy).not.toHaveBeenCalled()
      expect(drauuMock.undo).not.toHaveBeenCalled()
      expect(drauuMock.redo).not.toHaveBeenCalled()
      modal.value = false
    }

    // The client shortcut may close the overview before the drawing listener sees Escape.
    showOverview.value = true
    const escapeEvent = dispatchKeydown('Escape', {}, () => showOverview.value = false)
    expect(escapeEvent.preventDefault).not.toHaveBeenCalled()
    expect(drawings.drawingEnabled.value).toBe(true)

    expect(dispatchKeydown('Digit2').preventDefault).toHaveBeenCalled()
    expect(drawings.brush.value.color).toBe(drawings.brushColors[1])
    expect(dispatchKeydown('KeyC').preventDefault).toHaveBeenCalled()
    expect(clearSpy).toHaveBeenCalledTimes(1)

    scope.stop()
  })

  it('keeps pointer-events-none on DrawingLayer when drawing is disallowed even if drawingEnabled is true', async () => {
    const { DrawingLayer, isPresenter, scope } = await setup({
      featureDrawings: true,
      presenterOnly: true,
      isPresenter: false,
      initialDrawingEnabled: true,
    })

    const playHtml = await renderToString(createSSRApp({
      render: () => h(DrawingLayer),
    }))
    expect(playHtml).toContain('pointer-events-none')
    expect(playHtml).not.toContain('touch-none')

    isPresenter.value = true
    const presenterHtml = await renderToString(createSSRApp({
      render: () => h(DrawingLayer),
    }))
    expect(presenterHtml).toContain('touch-none')
    expect(presenterHtml).not.toContain('pointer-events-none')

    scope.stop()
  })

  it('keeps normal slide shortcuts active and makes toggleDrawing a no-op when drawing is disallowed', async () => {
    const { drawings, setupShortcuts, getShortcutContext, magicKeys, isPresenter, showOverview, scope } = await setup({
      featureDrawings: true,
      presenterOnly: true,
      isPresenter: false,
      initialDrawingEnabled: true,
    })

    const shortcuts = scope.run(() => setupShortcuts())!
    const getKeyRef = (name: string) => shortcuts.find(s => s.name === name)!.key as { value: boolean }

    magicKeys.d.value = true
    magicKeys.o.value = true
    magicKeys.g.value = true
    magicKeys.escape.value = true

    // In play mode with presenterOnly: true, slide shortcuts must remain active
    expect(getKeyRef('toggle_dark').value).toBe(true)
    expect(getKeyRef('toggle_overview').value).toBe(true)
    expect(getKeyRef('goto').value).toBe(true)
    expect(getKeyRef('hide_overview').value).toBe(true)

    // toggleDrawing must not mutate drawingEnabled while disallowed
    getShortcutContext().toggleDrawing()
    expect(drawings.drawingEnabled.value).toBe(true)

    // In presenter mode, active drawing suppresses those slide shortcuts and toggleDrawing works
    isPresenter.value = true
    expect(getKeyRef('toggle_dark').value).toBe(false)
    expect(getKeyRef('toggle_overview').value).toBe(false)
    expect(getKeyRef('goto').value).toBe(false)
    expect(getKeyRef('hide_overview').value).toBe(false)

    showOverview.value = true
    expect(getKeyRef('hide_overview').value).toBe(true)
    showOverview.value = false
    expect(getKeyRef('hide_overview').value).toBe(false)

    getShortcutContext().toggleDrawing()
    expect(drawings.drawingEnabled.value).toBe(false)
    expect(getKeyRef('toggle_dark').value).toBe(true)

    scope.stop()
  })

  it('safely ignores sync patches, clear, loadCanvas, and keydown when drauu is unmounted', async () => {
    const {
      drawings,
      drauuMock,
      clearSpy,
      loadSpy,
      patchDrawingState,
      setDump,
      emitDrauu,
      emitPatch,
      dispatchKeydown,
      scope,
    } = await setup({
      featureDrawings: true,
      initialDrawingEnabled: true,
      initialMounted: false,
    })

    await Promise.resolve()

    expect(() => emitPatch({ 1: '<path d="M0 0"/>' })).not.toThrow()
    expect(() => drawings.loadCanvas()).not.toThrow()
    expect(() => drawings.clear()).not.toThrow()
    expect(loadSpy).not.toHaveBeenCalled()
    expect(clearSpy).not.toHaveBeenCalled()
    expect(patchDrawingState).not.toHaveBeenCalled()

    const clearEvent = dispatchKeydown('KeyC')
    const modeEvent = dispatchKeydown('KeyR')
    expect(clearSpy).not.toHaveBeenCalled()
    expect(drawings.drawingMode.value).toBe('stylus')
    expect(clearEvent.preventDefault).not.toHaveBeenCalled()
    expect(modeEvent.preventDefault).not.toHaveBeenCalled()

    // Once mounted again, local edits still sync normally (disableDump is not stuck)
    drauuMock.mounted = true
    drauuMock.el = {
      children: [{}],
    }
    setDump('<path d="M1 1"/>')
    emitDrauu('changed')
    expect(patchDrawingState).toHaveBeenCalledWith(1, '<path d="M1 1"/>')

    scope.stop()
  })

  it('resets disableDump via finally if drauu.load throws during sync', async () => {
    const { loadSpy, patchDrawingState, setDump, emitDrauu, emitPatch, scope } = await setup({
      featureDrawings: true,
      initialMounted: true,
    })

    await Promise.resolve()
    patchDrawingState.mockClear()

    loadSpy.mockImplementationOnce(() => {
      throw new Error('load failed')
    })

    expect(() => emitPatch({ 1: '<path d="M0 0"/>' })).toThrow('load failed')

    // Subsequent local changes must still sync because disableDump was reset in finally
    setDump('<path d="M2 2"/>')
    emitDrauu('changed')
    expect(patchDrawingState).toHaveBeenCalledWith(1, '<path d="M2 2"/>')

    scope.stop()
  })

  it('skips reloading the current slide when a remote patch only edits another slide', async () => {
    const { drawings, loadSpy, setDump, emitPatch, scope } = await setup({
      featureDrawings: true,
      initialMounted: true,
      initialDrawings: {
        1: '<path id="s1"/>',
      },
    })

    await Promise.resolve()
    setDump('<path id="s1"/>')
    drawings.loadCanvas(1)
    loadSpy.mockClear()

    // Remote tab edits slide 2 while slide 1 is unchanged -> must not reload slide 1
    emitPatch({
      1: '<path id="s1"/>',
      2: '<path id="s2"/>',
    })
    expect(loadSpy).not.toHaveBeenCalled()

    // Even if slide 1 has an unsynced / in-progress local stroke, another slide's edit must not wipe it
    setDump('<path id="s1"/><path id="wip"/>')
    emitPatch({
      1: '<path id="s1"/>',
      2: '<path id="s2-updated"/>',
    })
    expect(loadSpy).not.toHaveBeenCalled()

    // When slide 1 itself is actually updated remotely, it must reload
    emitPatch({
      1: '<path id="s1-remote"/>',
      2: '<path id="s2-updated"/>',
    })
    expect(loadSpy).toHaveBeenCalledTimes(1)
    expect(loadSpy).toHaveBeenCalledWith('<path id="s1-remote"/>')

    // When slide 1 is cleared remotely, it must reload with empty string
    loadSpy.mockClear()
    setDump('<path id="s1-remote"/>')
    emitPatch({
      1: '',
      2: '<path id="s2-updated"/>',
    })
    expect(loadSpy).toHaveBeenCalledTimes(1)
    expect(loadSpy).toHaveBeenCalledWith('')

    scope.stop()
  })

  it('updates lastSyncedContent when skipping an identical canvas so remote redo is not dropped', async () => {
    const { drawings, loadSpy, patchDrawingState, setDump, emitPatch, scope } = await setup({
      featureDrawings: true,
      syncAll: false,
      isPresenter: false,
      initialMounted: true,
    })

    await Promise.resolve()
    loadSpy.mockClear()
    patchDrawingState.mockClear()

    // Presenter draws stroke S1 -> viewer loads it
    emitPatch({ 1: '<path id="s1"/>' })
    setDump('<path id="s1"/>')
    expect(loadSpy).toHaveBeenCalledTimes(1)
    expect(loadSpy).toHaveBeenCalledWith('<path id="s1"/>')
    loadSpy.mockClear()

    // Viewer clears locally (syncAll: false -> does not patch remote state)
    drawings.clear()
    setDump('')
    expect(patchDrawingState).not.toHaveBeenCalled()

    // Unrelated slide 2 edit while slide 1 is still S1 remotely -> must not overwrite local clear
    emitPatch({
      1: '<path id="s1"/>',
      2: '<path id="s2"/>',
    })
    expect(loadSpy).not.toHaveBeenCalled()

    // Presenter undoes S1 -> remote sends '' matching viewer's empty canvas:
    // skip redundant drauu.load('') but advance lastSyncedContent to ''
    emitPatch({ 1: '' })
    expect(loadSpy).not.toHaveBeenCalled()

    // Presenter redoes S1 -> remote sends S1 again: must reload instead of dropping
    emitPatch({ 1: '<path id="s1"/>' })
    expect(loadSpy).toHaveBeenCalledTimes(1)
    expect(loadSpy).toHaveBeenCalledWith('<path id="s1"/>')

    scope.stop()
  })

  it('ignores out-of-range digit color shortcuts like Digit0 and selects valid colors for Digit1-Digit7', async () => {
    const { drawings, dispatchKeydown, scope } = await setup({
      featureDrawings: true,
      initialDrawingEnabled: true,
    })

    const initialColor = drawings.brush.value.color
    const digit0Event = dispatchKeydown('Digit0')
    expect(drawings.brush.value.color).toBe(initialColor)
    expect(digit0Event.preventDefault).not.toHaveBeenCalled()
    expect(digit0Event.stopPropagation).not.toHaveBeenCalled()

    const digit8Event = dispatchKeydown('Digit8')
    expect(drawings.brush.value.color).toBe(initialColor)
    expect(digit8Event.preventDefault).not.toHaveBeenCalled()

    const digit3Event = dispatchKeydown('Digit3')
    expect(drawings.brush.value.color).toBe(drawings.brushColors[2])
    expect(digit3Event.preventDefault).toHaveBeenCalledTimes(1)
    expect(digit3Event.stopPropagation).toHaveBeenCalledTimes(1)

    const digit7Event = dispatchKeydown('Digit7')
    expect(drawings.brush.value.color).toBe(drawings.brushColors[6])
    expect(digit7Event.preventDefault).toHaveBeenCalledTimes(1)

    scope.stop()
  })

  it('heals missing brush color from corrupted localStorage on startup', async () => {
    const { drawings, scope } = await setup({
      featureDrawings: true,
      initialBrush: {
        size: 4,
        mode: 'stylus',
      },
    })

    expect(drawings.brush.value.color).toBe(drawings.brushColors[0])

    scope.stop()
  })

  it('derives drawingMode from persisted localStorage brush state across reloads', async () => {
    const rectSetup = await setup({
      featureDrawings: true,
      initialBrush: {
        color: '#ff595e',
        size: 4,
        mode: 'rectangle',
        arrowEnd: false,
      },
    })
    expect(rectSetup.drawings.drawingMode.value).toBe('rectangle')
    rectSetup.scope.stop()

    vi.resetModules()
    const arrowSetup = await setup({
      featureDrawings: true,
      initialBrush: {
        color: '#ff595e',
        size: 4,
        mode: 'line',
        arrowEnd: true,
      },
    })
    expect(arrowSetup.drawings.drawingMode.value).toBe('arrow')

    arrowSetup.drawings.drawingMode.value = 'line'
    expect(arrowSetup.drawings.drawingMode.value).toBe('line')
    expect(arrowSetup.drawings.brush.value.arrowEnd).toBe(false)

    arrowSetup.drawings.drawingMode.value = 'arrow'
    expect(arrowSetup.drawings.drawingMode.value).toBe('arrow')
    expect(arrowSetup.drawings.brush.value.mode).toBe('line')
    expect(arrowSetup.drawings.brush.value.arrowEnd).toBe(true)
    arrowSetup.scope.stop()

    vi.resetModules()
    const eraserSetup = await setup({
      featureDrawings: true,
      initialBrush: {
        color: '#ff595e',
        size: 4,
        mode: 'eraseLine',
        arrowEnd: false,
      },
    })
    expect(eraserSetup.drawings.drawingMode.value).toBe('eraseLine')
    eraserSetup.scope.stop()
  })

  it('cleans up keydown listener, slide watcher, and patch callback when shared scope is disposed', async () => {
    const {
      useDrawings,
      scope,
      currentSlideNo,
      clearSpy,
      loadSpy,
      keydownCaptureListeners,
      keydownListeners,
      patchListeners,
      windowMock,
    } = await setup({
      featureDrawings: true,
      initialMounted: true,
      initialDrawings: {
        1: '<path id="s1"/>',
        2: '<path id="s2"/>',
        3: '<path id="s3"/>',
      },
    })

    expect(keydownCaptureListeners).toHaveLength(1)
    expect(keydownListeners).toHaveLength(1)
    expect(patchListeners).toHaveLength(1)

    loadSpy.mockClear()
    clearSpy.mockClear()

    // Disposing the last subscriber's scope (e.g. route unmount) must remove all listeners/watchers
    scope.stop()
    expect(windowMock.removeEventListener).toHaveBeenCalledTimes(2)
    expect(keydownCaptureListeners).toHaveLength(0)
    expect(keydownListeners).toHaveLength(0)
    expect(patchListeners).toHaveLength(0)

    currentSlideNo.value = 2
    await Promise.resolve()
    expect(loadSpy).not.toHaveBeenCalled()
    expect(clearSpy).not.toHaveBeenCalled()

    // Mounting a fresh route scope repeatedly must never accumulate duplicate listeners or callbacks
    for (let i = 0; i < 3; i++) {
      const nextScope = effectScope()
      nextScope.run(() => useDrawings())
      expect(keydownCaptureListeners).toHaveLength(1)
      expect(keydownListeners).toHaveLength(1)
      expect(patchListeners).toHaveLength(1)
      nextScope.stop()
      expect(keydownCaptureListeners).toHaveLength(0)
      expect(keydownListeners).toHaveLength(0)
      expect(patchListeners).toHaveLength(0)
    }

    // Re-mounting restores slide watching cleanly
    const finalScope = effectScope()
    finalScope.run(() => useDrawings())
    loadSpy.mockClear()
    currentSlideNo.value = 3
    await Promise.resolve()
    expect(loadSpy).toHaveBeenCalledTimes(1)
    expect(loadSpy).toHaveBeenCalledWith('<path id="s3"/>')
    finalScope.stop()
  })

  it('does not listen to cross-tab storage changes for drawingEnabled and drawingPinned', async () => {
    const { drawings, getStorageOptions, dispatchStorageEvent, scope } = await setup({
      featureDrawings: true,
    })

    expect(getStorageOptions('slidev-drawing-enabled')).toEqual({ listenToStorageChanges: false })
    expect(getStorageOptions('slidev-drawing-pinned')).toEqual({ listenToStorageChanges: false })
    expect(drawings.drawingEnabled.value).toBe(false)
    expect(drawings.drawingPinned.value).toBe(false)

    dispatchStorageEvent('slidev-drawing-enabled', 'true')
    dispatchStorageEvent('slidev-drawing-pinned', 'true')

    expect(drawings.drawingEnabled.value).toBe(false)
    expect(drawings.drawingPinned.value).toBe(false)

    scope.stop()
  })

  it('hydrates drawingEnabled and drawingPinned from localStorage on startup', async () => {
    const { drawings, scope } = await setup({
      featureDrawings: true,
      initialDrawingEnabled: true,
      initialDrawingPinned: true,
    })

    expect(drawings.drawingEnabled.value).toBe(true)
    expect(drawings.drawingPinned.value).toBe(true)

    scope.stop()
  })

  it('resets isDrawing when a stroke ends, cancels, unmounts, or the scope disposes', async () => {
    const { drawings, emitDrauu, scope } = await setup({
      featureDrawings: true,
    })

    for (const event of ['end', 'canceled', 'unmounted'] as const) {
      emitDrauu('start')
      expect(drawings.isDrawing.value).toBe(true)
      emitDrauu(event)
      expect(drawings.isDrawing.value).toBe(false)
    }

    emitDrauu('start')
    expect(drawings.isDrawing.value).toBe(true)
    scope.stop()
    expect(drawings.isDrawing.value).toBe(false)
  })
})
