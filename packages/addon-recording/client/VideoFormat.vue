<script setup lang="ts">
import SegmentControl from '@slidev/client/internals/SegmentControl.vue'
import { mimeExtMap, mimeType, supportedMimeTypes } from './recording'

const mimeTypeOptions = supportedMimeTypes.map(mime => ({
  value: mime,
  label: mimeExtMap[mime].toUpperCase(),
}))
</script>

<template>
  <SegmentControl
    v-if="mimeTypeOptions.length"
    v-model="mimeType"
    :options="mimeTypeOptions"
  />
</template>
