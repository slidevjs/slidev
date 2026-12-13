<script setup lang="ts">
import type { PropType, StyleValue } from 'vue'
import type { ImageLayoutOptions } from '../layoutHelper'
import { computed } from 'vue'
import { handleBackground, resolveImageOptions } from '../layoutHelper'

const props = defineProps({
  image: {
    type: [String, Object] as PropType<string | ImageLayoutOptions>,
  },
  class: {
    type: String,
  },
  backgroundSize: {
    type: String,
    default: 'cover',
  },
})

const imageOptions = computed(() => resolveImageOptions(props.image))
const containerStyle = computed(() => imageOptions.value.width
  ? { gridTemplateColumns: `minmax(0, 1fr) ${imageOptions.value.width}` }
  : undefined)
const imageStyle = computed<StyleValue>(() => [
  handleBackground(imageOptions.value.src, false, props.backgroundSize),
  { height: imageOptions.value.height },
  imageOptions.value.style,
])
</script>

<template>
  <div
    class="grid grid-cols-2 w-full h-full auto-rows-fr"
    :style="containerStyle"
  >
    <div class="slidev-layout default" :class="props.class">
      <slot />
    </div>
    <div class="w-full h-full" :class="imageOptions.class" :style="imageStyle" />
  </div>
</template>
