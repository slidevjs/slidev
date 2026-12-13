<script setup lang="ts">
import type { PropType, StyleValue } from 'vue'
import type { ImageForeground, ImageLayoutOptions } from '../layoutHelper'
import { computed } from 'vue'
import { handleBackground, resolveImageOptions } from '../layoutHelper'

const props = defineProps({
  image: {
    type: [String, Object] as PropType<string | ImageLayoutOptions>,
  },
  backgroundSize: {
    type: String,
    default: 'cover',
  },
  imageForeground: {
    type: String as PropType<ImageForeground>,
    default: 'light',
    validator: (value: string) => ['light', 'dark'].includes(value),
  },
})

const imageOptions = computed(() => resolveImageOptions(props.image))
const imageStyle = computed<StyleValue>(() => [
  handleBackground(imageOptions.value.src, false, props.backgroundSize, props.imageForeground),
  { width: imageOptions.value.width, height: imageOptions.value.height },
  imageOptions.value.style,
])
</script>

<template>
  <div class="slidev-layout w-full h-full" :class="imageOptions.class" :style="imageStyle">
    <slot />
  </div>
</template>
