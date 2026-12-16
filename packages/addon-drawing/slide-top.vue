<script setup lang="ts">
import { slideHeight, slideWidth, useSlideContext } from '@slidev/client'
import { computed } from 'vue'
import DrawingPreview from './client/DrawingPreview.vue'

const { $page, $renderContext, $zoom } = useSlideContext()

const style = computed(() => $zoom.value === 1
  ? undefined
  : {
      width: `${slideWidth.value}px`,
      height: `${slideHeight.value}px`,
      transformOrigin: 'top left',
      transform: `scale(${1 / $zoom.value})`,
    })
</script>

<template>
  <DrawingPreview v-if="$renderContext === 'overview'" :page="$page" :style="style" />
</template>
