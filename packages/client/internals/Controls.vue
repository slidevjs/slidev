<script setup lang="ts">
import type { Ref } from 'vue'
import { defineAsyncComponent, ref, shallowRef, watch } from 'vue'
import { configs } from '../env'
import { currentContextMenu } from '../logic/contextMenu'
import { showInfoDialog, showRecordingDialog } from '../state'
import Goto from './Goto.vue'
import QuickOverview from './QuickOverview.vue'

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

const InfoDialog = defineAsyncComponent(() => import('./InfoDialog.vue'))
const ContextMenu = defineAsyncComponent(() => import('./ContextMenu.vue'))

const WebCamera = shallowRef<any>()
const RecordingDialog = __SLIDEV_FEATURE_RECORD__
  ? defineAsyncComponent(() => import('./RecordingDialog.vue'))
  : null
if (__SLIDEV_FEATURE_RECORD__) {
  import('./WebCamera.vue').then(v => WebCamera.value = v.default)
}

const hasOpenedRecording = useOnceTruthy(() => showRecordingDialog.value)
const hasOpenedInfo = useOnceTruthy(() => showInfoDialog.value)
const hasOpenedContextMenu = useOnceTruthy(() => currentContextMenu.value)
</script>

<template>
  <QuickOverview />
  <Goto />
  <WebCamera v-if="WebCamera" />
  <RecordingDialog v-if="RecordingDialog && hasOpenedRecording" v-model="showRecordingDialog" />
  <InfoDialog v-if="configs.info && hasOpenedInfo" v-model="showInfoDialog" />
  <ContextMenu v-if="hasOpenedContextMenu" />
</template>
