<script setup lang="ts">
import IconButton from '@slidev/client/internals/IconButton.vue'
import VerticalDivider from '@slidev/client/internals/VerticalDivider.vue'
import { useDrawings } from './client/useDrawings'

const { brush, drawingAllowed, drawingEnabled } = useDrawings()
</script>

<template>
  <template v-if="drawingAllowed">
    <VerticalDivider class="lt-sm:hidden" />
    <IconButton
      class="relative"
      :title="drawingEnabled ? 'Hide drawing toolbar' : 'Show drawing toolbar'"
      :active="drawingEnabled"
      @click="drawingEnabled = !drawingEnabled"
    >
      <div class="i-carbon:pen" />
      <div
        v-if="drawingEnabled"
        class="absolute left-1 right-1 bottom-0 h-0.7 rounded-full"
        :style="{ background: brush.color }"
      />
    </IconButton>
  </template>
</template>
