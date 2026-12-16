<script setup lang="ts">
import { useSlideContext } from '@slidev/client'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useDrawings } from './useDrawings'

const { drauu, drawingAllowed, drawingEnabled, loadCanvas } = useDrawings()
const isActive = computed(() => drawingAllowed.value && drawingEnabled.value)

const scale = useSlideContext().$scale
const svg = ref<SVGSVGElement>()

onMounted(() => {
  drauu.mount(svg.value!, svg.value!.parentElement!)
  watch(scale, scale => drauu.options.coordinateScale = 1 / scale, { immediate: true })
  loadCanvas()
})

onBeforeUnmount(() => {
  drauu.unmount()
})
</script>

<template>
  <svg
    ref="svg"
    class="w-full h-full absolute top-0"
    :class="{ 'pointer-events-none': !isActive, 'touch-none': isActive }"
  />
</template>
