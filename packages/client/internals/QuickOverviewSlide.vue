<script setup lang="ts">
import type { SlideRoute } from '@slidev/types'
import { useIntersectionObserver } from '@vueuse/core'
import { computed, ref, useTemplateRef } from 'vue'
import { createFixedClicks } from '../composables/useClicks'
import { CLICKS_MAX } from '../constants'
import { slideAspect } from '../env'
import SlideContainer from './SlideContainer.vue'
import SlideWrapper from './SlideWrapper.vue'

const props = defineProps<{
  route: SlideRoute
  width: number
}>()

const root = useTemplateRef<HTMLElement>('root')
const clicksContext = computed(() => createFixedClicks(props.route, CLICKS_MAX))

// Rendering every slide at once makes opening slow on large decks,
// so each slide waits until its card gets close to the visible area.
const shouldRender = ref(false)
const { stop } = useIntersectionObserver(
  root,
  (entries) => {
    if (entries.some(entry => entry.isIntersecting)) {
      shouldRender.value = true
      stop()
    }
  },
  {
    root: () => root.value?.closest<HTMLElement>('.quick-overview-container'),
    rootMargin: '50%',
  },
)
</script>

<template>
  <div ref="root" :style="{ width: `${width}px`, height: `${width / slideAspect}px` }">
    <SlideContainer
      v-if="shouldRender"
      :no="route.no"
      :use-snapshot="true"
      :width="width"
      class="pointer-events-none"
    >
      <SlideWrapper
        :clicks-context="clicksContext"
        :route="route"
        render-context="overview"
      />
    </SlideContainer>
  </div>
</template>
