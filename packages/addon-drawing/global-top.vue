<script setup lang="ts">
import { useNav, useSlideContext } from '@slidev/client'
import { defineAsyncComponent } from 'vue'
import DrawingLayer from './client/DrawingLayer.vue'
import DrawingPreview from './client/DrawingPreview.vue'
import { useDrawings } from './client/useDrawings'

const DrawingControls = defineAsyncComponent(() => import('./client/DrawingControls.vue'))

const { $nav } = useSlideContext()
const { isPrintMode } = useNav()
const { drawingAllowed, drawingEnabled, drawingPinned } = useDrawings()
</script>

<template>
  <DrawingPreview v-if="isPrintMode" :page="$nav.currentSlideNo" />
  <template v-else>
    <DrawingLayer />
    <Teleport to="body">
      <DrawingControls v-if="drawingAllowed && (drawingEnabled || drawingPinned)" />
    </Teleport>
  </template>
</template>
