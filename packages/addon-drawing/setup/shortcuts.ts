import { defineShortcutsSetup } from '@slidev/types'
import { and, not } from '@vueuse/math'
import { useDrawings } from '../client/useDrawings'

const BLOCKED_WHILE_DRAWING = new Set([
  'toggle_dark',
  'toggle_overview',
  'hide_overview',
  'goto',
])

export default defineShortcutsSetup((_nav, base) => {
  const { drawingAllowed, drawingEnabled } = useDrawings()
  const notDrawing = not(and(drawingAllowed, drawingEnabled))

  return base.map((shortcut) => {
    if (shortcut.name && BLOCKED_WHILE_DRAWING.has(shortcut.name) && typeof shortcut.key !== 'string') {
      return {
        ...shortcut,
        key: and(shortcut.key, notDrawing),
      }
    }
    return shortcut
  })
})
