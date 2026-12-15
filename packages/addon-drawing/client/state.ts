import type { DrawingsState } from '@slidev/client'
import { createSyncState } from '@slidev/client'
// @ts-expect-error - virtual module
import serverDrawingState from 'server-reactive:drawings?diff'

export type { DrawingsState }

export const {
  init: initDrawingState,
  onPatch: onPatchDrawingState,
  onUpdate: onDrawingUpdate,
  patch: patchDrawingState,
  state: drawingState,
} = createSyncState<DrawingsState>(
  serverDrawingState,
  serverDrawingState,
  __SLIDEV_FEATURE_DRAWINGS_PERSIST__,
)
