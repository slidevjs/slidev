<script setup lang="ts">
import { mimeExtMap, mimeType, supportedMimeTypes } from '../logic/recording'
import SegmentControl from './SegmentControl.vue'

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
