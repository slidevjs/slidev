import type { Brush, Options as DrauuOptions, DrawingMode } from 'drauu'
import { configs, useNav } from '@slidev/client'
import { isDrawing } from '@slidev/client/state/drawings.ts'
import { isInputting, showInfoDialog, showOverview } from '@slidev/client/state/index.ts'
import { createSharedComposable, useLocalStorage } from '@vueuse/core'
import { createDrauu } from 'drauu'
import { computed, markRaw, onScopeDispose, reactive, ref, watch } from 'vue'
import { drawingState, onPatchDrawingState, patchDrawingState } from './state'

export const useDrawings = createSharedComposable(() => {
  const { currentSlideNo, isPresenter, isEmbedded, isPrintMode } = useNav()

  const brushColors = [
    '#ff595e',
    '#ffca3a',
    '#8ac926',
    '#1982c4',
    '#6a4c93',
    '#ffffff',
    '#000000',
  ]

  const drawingEnabled = useLocalStorage('slidev-drawing-enabled', false, { listenToStorageChanges: false })
  const drawingPinned = useLocalStorage('slidev-drawing-pinned', false, { listenToStorageChanges: false })
  const brush = useLocalStorage<Brush>('slidev-drawing-brush', {
    color: brushColors[0],
    size: 4,
    mode: 'stylus',
  })
  if (!brush.value.color)
    brush.value.color = brushColors[0]

  const canUndo = ref(false)
  const canRedo = ref(false)
  const canClear = ref(false)

  const drawingAllowed = computed(() =>
    __SLIDEV_FEATURE_DRAWINGS__
    && (!configs.drawings.presenterOnly || isPresenter.value)
    && !isEmbedded.value
    && !isPrintMode.value,
  )
  const syncUp = computed(() => configs.drawings.syncAll || isPresenter.value)
  let disableDump = false
  let lastSyncedContent = ''

  const drawingMode = computed<DrawingMode | 'arrow'>({
    get() {
      if (brush.value.mode === 'line' && brush.value.arrowEnd)
        return 'arrow'
      return brush.value.mode || 'stylus'
    },
    set(v: DrawingMode | 'arrow') {
      if (v === 'arrow') {
        // eslint-disable-next-line ts/no-use-before-define
        drauu.mode = 'line'
        brush.value.arrowEnd = true
      }
      else {
        // eslint-disable-next-line ts/no-use-before-define
        drauu.mode = v
        brush.value.arrowEnd = false
      }
    },
  })

  const drauuOptions: DrauuOptions = reactive({
    brush,
    acceptsInputTypes: computed(() => {
      if (!drawingAllowed.value)
        return []
      return drawingEnabled.value
        ? undefined
        : ['pen' as const]
    }),
    coordinateTransform: false,
  })

  const drauu = markRaw(createDrauu(drauuOptions))

  function clearDrauu() {
    if (!drauu.mounted)
      return
    drauu.clear()
    if (syncUp.value) {
      lastSyncedContent = ''
      patchDrawingState(currentSlideNo.value, '')
    }
  }

  function updateState() {
    canRedo.value = drauu.canRedo()
    canUndo.value = drauu.canUndo()
    canClear.value = !!drauu.el?.children.length
  }

  function loadCanvas(page?: number) {
    if (!drauu.mounted)
      return
    disableDump = true
    try {
      const data = drawingState[page || currentSlideNo.value]
      if (data != null)
        drauu.load(data)
      else
        drauu.clear()
      lastSyncedContent = data || ''
      updateState()
    }
    finally {
      disableDump = false
    }
  }

  drauu.on('changed', () => {
    updateState()
    if (!disableDump && drauu.mounted) {
      const dump = drauu.dump()
      const key = currentSlideNo.value
      if ((drawingState[key] || '') !== dump && syncUp.value) {
        lastSyncedContent = dump
        patchDrawingState(key, dump)
      }
    }
  })

  const stopPatch = onPatchDrawingState((state) => {
    if (!drauu.mounted)
      return
    const next = state[currentSlideNo.value]
    if (next == null)
      return
    const content = next || ''
    if (content === lastSyncedContent)
      return
    if (drauu.dump() === content) {
      lastSyncedContent = content
      return
    }
    disableDump = true
    try {
      drauu.load(content)
      lastSyncedContent = content
    }
    finally {
      disableDump = false
    }
    updateState()
  })

  watch(currentSlideNo, () => {
    if (!drauu.mounted)
      return
    loadCanvas()
  }, { immediate: true })

  function resetDrawing() {
    isDrawing.value = false
  }

  drauu.on('start', () => isDrawing.value = true)
  drauu.on('end', resetDrawing)
  drauu.on('canceled', resetDrawing)
  drauu.on('unmounted', resetDrawing)

  // Overview shortcuts can close the overview synchronously before this listener runs.
  const modalKeydowns = new WeakSet<KeyboardEvent>()
  function onKeydownCapture(e: KeyboardEvent) {
    if (showOverview.value || showInfoDialog.value)
      modalKeydowns.add(e)
  }

  function onKeydown(e: KeyboardEvent) {
    if (
      modalKeydowns.delete(e)
      || showOverview.value
      || showInfoDialog.value
      || !drawingAllowed.value
      || !drawingEnabled.value
      || !drauu.mounted
      || isInputting.value
    ) {
      return
    }

    const noModifier = !e.ctrlKey && !e.altKey && !e.shiftKey && !e.metaKey
    let handled = true
    if (e.code === 'KeyZ' && (e.ctrlKey || e.metaKey)) {
      if (e.shiftKey)
        drauu.redo()
      else
        drauu.undo()
    }
    else if (e.code === 'Escape') {
      drawingEnabled.value = false
    }
    else if (e.code === 'KeyL' && noModifier) {
      drawingMode.value = 'line'
    }
    else if (e.code === 'KeyA' && noModifier) {
      drawingMode.value = 'arrow'
    }
    else if (e.code === 'KeyS' && noModifier) {
      drawingMode.value = 'stylus'
    }
    else if (e.code === 'KeyR' && noModifier) {
      drawingMode.value = 'rectangle'
    }
    else if (e.code === 'KeyE' && noModifier) {
      drawingMode.value = 'ellipse'
    }
    else if (e.code === 'KeyC' && noModifier) {
      clearDrauu()
    }
    else if (e.code.startsWith('Digit') && noModifier) {
      const index = Number(e.code.slice(5))
      if (index >= 1 && index <= brushColors.length)
        brush.value.color = brushColors[index - 1]
      else
        handled = false
    }
    else {
      handled = false
    }

    if (handled) {
      e.preventDefault()
      e.stopPropagation()
    }
  }

  window.addEventListener('keydown', onKeydownCapture, true)
  window.addEventListener('keydown', onKeydown, false)

  onScopeDispose(() => {
    resetDrawing()
    stopPatch?.()
    window.removeEventListener('keydown', onKeydownCapture, true)
    window.removeEventListener('keydown', onKeydown, false)
  })

  return {
    brush,
    brushColors,
    canClear,
    canRedo,
    canUndo,
    clear: clearDrauu,
    drauu,
    drauuOptions,
    drawingAllowed,
    drawingEnabled,
    drawingMode,
    drawingPinned,
    drawingState,
    isDrawing,
    loadCanvas,
  }
})
