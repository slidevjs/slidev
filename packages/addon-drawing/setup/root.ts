import { slidesTitle } from '@slidev/client'
import { registerDrawingsProvider } from '@slidev/client/state/drawings.ts'
import { defineRootSetup } from '@slidev/types'
import { drawingState, initDrawingState, onDrawingUpdate } from '../client/state'
import { useDrawings } from '../client/useDrawings'

export default defineRootSetup(() => {
  registerDrawingsProvider({
    state: drawingState,
    onUpdate: onDrawingUpdate,
    useDrawings,
  })
  initDrawingState(`${slidesTitle} - drawings`)
})
