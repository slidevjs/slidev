<script setup lang="ts">
import { useNav } from '@slidev/client'
import { defineAsyncComponent } from 'vue'
import { showRecordingDialog } from './client/state'
import WebCamera from './client/WebCamera.vue'

const RecordingDialog = defineAsyncComponent(() => import('./client/RecordingDialog.vue'))

const { isPrintMode } = useNav()
</script>

<template>
  <Teleport v-if="!isPrintMode" to="body">
    <WebCamera />
    <RecordingDialog v-if="showRecordingDialog" v-model="showRecordingDialog" />
  </Teleport>
</template>
