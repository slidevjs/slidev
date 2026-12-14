<script setup lang="ts">
import type { SlideRoute } from '@slidev/types'
import { resolveSlideExport } from '@slidev/parser/utils'
import { recomputeAllPoppers } from 'floating-vue'
import { computed, shallowRef, TransitionGroup, watchEffect } from 'vue'
import { GlobalBottom, GlobalTop } from '#slidev/global-layers'
import { createFixedClicks } from '../composables/useClicks'
import { useNav } from '../composables/useNav'
import { usePreloadImages } from '../composables/usePreloadImages'
import { useViewTransition } from '../composables/useViewTransition'
import { CLICKS_MAX } from '../constants'
import { activeDragElement, disableTransition, hmrSkipTransition } from '../state'
import DragControl from './DragControl.vue'
import SlideWrapper from './SlideWrapper.vue'

defineProps<{
  renderContext: 'slide' | 'presenter'
}>()

const {
  currentSlideRoute,
  currentTransition,
  getPrimaryClicks,
  prevRoute,
  nextRoute,
  slides,
  isPrintMode,
  isPrintWithClicks,
  clicksDirection,
  printRange,
} = useNav()

function preloadRoute(route: SlideRoute) {
  if (route.meta.preload !== false) {
    route.meta.__preloaded = true
    route.load()
  }
}
// preload current, prev and next slides
watchEffect(() => {
  preloadRoute(currentSlideRoute.value)
  preloadRoute(prevRoute.value)
  preloadRoute(nextRoute.value)
})
// preload all slides after 3s
watchEffect((onCleanup) => {
  const routes = slides.value
  const timeout = setTimeout(() => {
    routes.forEach(preloadRoute)
  }, 3000)
  onCleanup(() => clearTimeout(timeout))
})

// preload images for nearby slides
usePreloadImages(currentSlideRoute, prevRoute, nextRoute, slides)

const hasViewTransition = useViewTransition()

const DrawingLayer = shallowRef<any>()
if (__SLIDEV_FEATURE_DRAWINGS__ || __SLIDEV_FEATURE_DRAWINGS_PERSIST__)
  import('./DrawingLayer.vue').then(v => DrawingLayer.value = v.default)

const loadedRoutes = computed(() => isPrintMode.value
  ? printRange.value.map(no => slides.value[no - 1])
  : slides.value.filter(r => r.meta?.__preloaded || r === currentSlideRoute.value),
)

function getClicksContext(route: SlideRoute) {
  if (isPrintMode.value) {
    const resolved = resolveSlideExport(route.meta.slide.frontmatter.export, isPrintWithClicks.value)
    if (!resolved.enabled || resolved.clicks === false)
      return createFixedClicks(route, CLICKS_MAX)
  }
  return getPrimaryClicks(route)
}

function onAfterLeave() {
  // After transition, we disable it so HMR won't trigger it again
  // We will turn it back on `nav.go` so the normal navigation would still work
  hmrSkipTransition.value = true
  // recompute poppers after transition
  recomputeAllPoppers()
}
</script>

<template>
  <!-- Global Bottom -->
  <GlobalBottom />

  <!-- Slides -->
  <component
    :is="(hasViewTransition && !isPrintMode && !hmrSkipTransition && !disableTransition) ? 'div' : TransitionGroup"
    v-bind="(hmrSkipTransition || disableTransition || isPrintMode) ? {} : currentTransition"
    id="slideshow"
    tag="div"
    :class="{
      'slidev-nav-go-forward': clicksDirection > 0,
      'slidev-nav-go-backward': clicksDirection < 0,
    }"
    @after-leave="onAfterLeave"
  >
    <template v-for="route of loadedRoutes" :key="route.no">
      <SlideWrapper
        v-show="route === currentSlideRoute"
        :class="{ 'slidev-page-active': route === currentSlideRoute }"
        :clicks-context="getClicksContext(route)"
        :route="route"
        :render-context="renderContext"
      />
    </template>
  </component>

  <DragControl v-if="activeDragElement" :data="activeDragElement" />

  <!-- Global Top -->
  <GlobalTop />

  <template v-if="(__SLIDEV_FEATURE_DRAWINGS__ || __SLIDEV_FEATURE_DRAWINGS_PERSIST__) && DrawingLayer">
    <DrawingLayer />
  </template>
</template>

<style scoped>
#slideshow {
  height: 100%;
}
</style>
