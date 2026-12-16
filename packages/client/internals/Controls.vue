<script setup lang="ts">
import type { Ref } from 'vue'
import { defineAsyncComponent, ref, watch } from 'vue'
import { configs } from '../env'
import { currentContextMenu } from '../logic/contextMenu'
import { showInfoDialog } from '../state'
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

const hasOpenedInfo = useOnceTruthy(() => showInfoDialog.value)
const hasOpenedContextMenu = useOnceTruthy(() => currentContextMenu.value)
</script>

<template>
  <QuickOverview />
  <Goto />
  <InfoDialog v-if="configs.info && hasOpenedInfo" v-model="showInfoDialog" />
  <ContextMenu v-if="hasOpenedContextMenu" />
</template>
