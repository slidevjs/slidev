<script setup lang="ts">
import type { Ref } from 'vue'
import { defineAsyncComponent, ref, shallowRef, watch } from 'vue'
import { useDrawings } from '../composables/useDrawings'
import { useNav } from '../composables/useNav'
import { configs } from '../env'
import { currentContextMenu } from '../logic/contextMenu'
import { showGotoDialog, showInfoDialog, showOverview, showRecordingDialog } from '../state'

function useOnceTruthy(source: () => unknown): Ref<boolean> {
  const opened = ref(Boolean(source()))
  if (!opened.value) {
    const stop = watch(source, (val) => {
      if (val) {
        opened.value = true
        stop()
      }
    })
  }
  return opened
}

const QuickOverview = defineAsyncComponent(() => import('./QuickOverview.vue'))
const Goto = defineAsyncComponent(() => import('./Goto.vue'))
const InfoDialog = defineAsyncComponent(() => import('./InfoDialog.vue'))
const ContextMenu = defineAsyncComponent(() => import('./ContextMenu.vue'))

const { isEmbedded } = useNav()
const { drawingEnabled: isDrawingActive, drawingPinned } = useDrawings()
const drawingAllowed = __SLIDEV_FEATURE_DRAWINGS__ && !configs.drawings.presenterOnly && !isEmbedded.value
const DrawingControls = drawingAllowed
  ? defineAsyncComponent(() => import('../internals/DrawingControls.vue'))
  : null

const WebCamera = shallowRef<any>()
const RecordingDialog = __SLIDEV_FEATURE_RECORD__
  ? defineAsyncComponent(() => import('./RecordingDialog.vue'))
  : null
if (__SLIDEV_FEATURE_RECORD__) {
  import('./WebCamera.vue').then(v => WebCamera.value = v.default)
}

const hasOpenedDrawing = useOnceTruthy(() => drawingAllowed && (isDrawingActive.value || drawingPinned.value))
const hasOpenedOverview = useOnceTruthy(() => showOverview.value)
const hasOpenedGoto = useOnceTruthy(() => showGotoDialog.value)
const hasOpenedRecording = useOnceTruthy(() => showRecordingDialog.value)
const hasOpenedInfo = useOnceTruthy(() => showInfoDialog.value)
const hasOpenedContextMenu = useOnceTruthy(() => currentContextMenu.value)
</script>

<template>
  <DrawingControls v-if="DrawingControls && hasOpenedDrawing" />
  <QuickOverview v-if="hasOpenedOverview" />
  <Goto v-if="hasOpenedGoto" />
  <WebCamera v-if="WebCamera" />
  <RecordingDialog v-if="RecordingDialog && hasOpenedRecording" v-model="showRecordingDialog" />
  <InfoDialog v-if="configs.info && hasOpenedInfo" v-model="showInfoDialog" />
  <ContextMenu v-if="hasOpenedContextMenu" />
</template>
