import { createSharedComposable } from '@vueuse/core'
import { computed, ref } from 'vue'
import { drawingState, getDrawingsProvider, isDrawing } from '../state/drawings'

const useFallbackDrawings = createSharedComposable(() => {
  const brushColors = [
    '#ff595e',
    '#ffca3a',
    '#8ac926',
    '#1982c4',
    '#6a4c93',
    '#ffffff',
    '#000000',
  ]
  const brush = ref({
    color: brushColors[0],
    size: 4,
    mode: 'stylus',
  })
  const drawingAllowed = computed(() => false)
  const drawingEnabled = ref(false)
  const drawingPinned = ref(false)
  const drawingMode = ref('stylus')
  const canUndo = ref(false)
  const canRedo = ref(false)
  const canClear = ref(false)

  return {
    brush,
    brushColors,
    canClear,
    canRedo,
    canUndo,
    clear: () => {},
    drauu: undefined as any,
    drauuOptions: {} as Record<string, any>,
    drawingAllowed,
    drawingEnabled,
    drawingMode,
    drawingPinned,
    drawingState,
    isDrawing,
    loadCanvas: () => {},
  }
})

export function useDrawings() {
  return getDrawingsProvider()?.useDrawings() ?? useFallbackDrawings()
}
