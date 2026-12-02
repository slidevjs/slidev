<script setup lang="ts">
import { useEventListener } from '@vueuse/core'
import { computed, ref, watch, watchEffect } from 'vue'
import { createFixedClicks } from '../composables/useClicks'
import { useNav } from '../composables/useNav'
import { CLICKS_MAX } from '../constants'
import { pathPrefix, slideAspect } from '../env'
import { currentOverviewPage, overviewRowCount } from '../logic/overview'
import { isScreenshotSupported } from '../logic/screenshot'
import { snapshotManager } from '../logic/snapshot'
import { breakpoints, showOverview, windowSize } from '../state'
import DrawingPreview from './DrawingPreview.vue'
import IconButton from './IconButton.vue'
import SlideContainer from './SlideContainer.vue'
import SlideWrapper from './SlideWrapper.vue'

const nav = useNav()
const { currentSlideNo, go: goSlide, slides, hasGrid } = nav

const numCols = computed(() => {
  if (!hasGrid.value)
    return 1
  return (slides.value[slides.value.length - 1]?.meta.slide?.gridCol ?? 0) + 1
})

function close() {
  showOverview.value = false
}

function go(page: number) {
  goSlide(page)
  close()
}

const cards = new Map<number, HTMLElement>()

const xs = breakpoints.smaller('xs')
const sm = breakpoints.smaller('sm')

const padding = 4 * 16 * 2
const gap = 2 * 16
const cardWidth = computed(() => {
  if (xs.value)
    return windowSize.width.value - padding
  else if (sm.value)
    return (windowSize.width.value - padding - gap) / 2
  return 300
})

// Leave room at the grid edges so its first and last cards can be centered too.
const gridPadding = computed(() => hasGrid.value
  ? {
      paddingBlock: `${Math.max(0, (windowSize.height.value - cardWidth.value / slideAspect.value - 2) / 2)}px`,
      paddingInline: `${Math.max(0, (windowSize.width.value - cardWidth.value) / 2)}px`,
    }
  : undefined)

function centerCurrentSlide() {
  if (showOverview.value)
    cards.get(currentOverviewPage.value)?.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' })
}

watch([showOverview, currentOverviewPage], centerCurrentSlide, { flush: 'post' })
watch([cardWidth, windowSize.width, windowSize.height], (_value, _oldValue, onCleanup) => {
  // The resize event updates viewport CSS after Vue's size watcher runs.
  const frame = requestAnimationFrame(centerCurrentSlide)
  onCleanup(() => cancelAnimationFrame(frame))
}, { flush: 'post' })

const rowCount = computed(() => {
  return Math.max(1, Math.floor((windowSize.width.value - padding + gap) / (cardWidth.value + gap)))
})

const keyboardBuffer = ref<string>('')

async function captureSlidesOverview() {
  showOverview.value = false
  await snapshotManager.startCapturing(nav)
  showOverview.value = true
}

useEventListener('keypress', (e) => {
  if (!showOverview.value) {
    keyboardBuffer.value = ''
    return
  }
  if (e.key === 'Enter') {
    e.preventDefault()
    if (keyboardBuffer.value) {
      go(+keyboardBuffer.value)
      keyboardBuffer.value = ''
    }
    else {
      go(currentOverviewPage.value)
    }
    return
  }
  const num = Number.parseInt(e.key.replace(/\D/g, ''))
  if (Number.isNaN(num)) {
    keyboardBuffer.value = ''
    return
  }
  if (!keyboardBuffer.value && num === 0)
    return

  keyboardBuffer.value += String(num)

  // beyond the number of slides, reset
  if (+keyboardBuffer.value > slides.value.length) {
    keyboardBuffer.value = ''
    return
  }

  const exactMatch = slides.value.find(i => String(i.no) === keyboardBuffer.value)
  if (exactMatch)
    currentOverviewPage.value = exactMatch.no

  // When the input number is the largest at the number of digits, we go to that page directly.
  if (+keyboardBuffer.value * 10 > slides.value.length) {
    go(+keyboardBuffer.value)
    keyboardBuffer.value = ''
  }
})

watch([showOverview, currentSlideNo], () => {
  if (showOverview.value) {
    currentOverviewPage.value = currentSlideNo.value
    keyboardBuffer.value = ''
  }
})

watchEffect(() => {
  overviewRowCount.value = rowCount.value
})
</script>

<template>
  <Transition
    enter-active-class="duration-150 ease-out"
    enter-from-class="opacity-0 scale-102 !backdrop-blur-0px"
    leave-active-class="duration-200 ease-in"
    leave-to-class="opacity-0 scale-102 !backdrop-blur-0px"
  >
    <div
      v-if="showOverview"
      class="fixed left-0 right-0 top-0 h-[calc(var(--vh,1vh)*100)] z-modal bg-main !bg-opacity-75 overflow-auto backdrop-blur-5px select-none"
      :class="hasGrid ? 'p-0' : 'p-16 py-20'"
      :style="gridPadding"
      @click="close"
    >
      <div
        class="grid gap-y-4 gap-x-8"
        :class="hasGrid ? 'w-max' : 'w-full'"
        :style="hasGrid
          ? `grid-template-columns: repeat(${numCols}, ${cardWidth}px)`
          : `grid-template-columns: repeat(auto-fit,minmax(${cardWidth}px,1fr))`"
      >
        <div
          v-for="(route, idx) of slides"
          :key="route.no"
          :ref="el => el ? cards.set(route.no, el as HTMLElement) : cards.delete(route.no)"
          class="relative"
          :style="hasGrid ? { gridColumn: (route.meta.slide?.gridCol ?? 0) + 1, gridRow: (route.meta.slide?.gridRow ?? 0) + 1 } : undefined"
        >
          <div
            class="inline-block border rounded overflow-hidden bg-main hover:border-primary transition"
            :class="(currentOverviewPage === route.no) ? 'border-primary' : 'border-main'"
            @click="go(route.no)"
          >
            <SlideContainer
              :key="route.no"
              :no="route.no"
              :use-snapshot="true"
              :width="cardWidth"
              class="pointer-events-none"
            >
              <SlideWrapper
                :clicks-context="createFixedClicks(route, CLICKS_MAX)"
                :route="route"
                render-context="overview"
              />
              <DrawingPreview :page="route.no" />
            </SlideContainer>
          </div>
          <div
            class="absolute top-0"
            :style="`left: ${cardWidth + 5}px`"
          >
            <template v-if="keyboardBuffer && String(idx + 1).startsWith(keyboardBuffer)">
              <span class="text-green font-bold">{{ keyboardBuffer }}</span>
              <span class="opacity-50">{{ String(idx + 1).slice(keyboardBuffer.length) }}</span>
            </template>
            <span v-else class="opacity-50">
              {{ idx + 1 }}
            </span>
          </div>
        </div>
      </div>
    </div>
  </Transition>
  <div
    v-show="showOverview"
    class="fixed top-4 right-4 z-modal text-gray-400 flex flex-col items-center gap-2"
  >
    <IconButton title="Close" class="text-2xl" @click="close">
      <div class="i-carbon:close" />
    </IconButton>
    <IconButton
      v-if="__SLIDEV_FEATURE_PRESENTER__"
      as="a"
      title="Slides Overview"
      target="_blank"
      :href="`${pathPrefix}overview`"
      tab-index="-1"
      class="text-2xl"
    >
      <div class="i-carbon:list-boxes" />
    </IconButton>
    <IconButton
      v-if="__DEV__ && isScreenshotSupported"
      title="Capture slides as images"
      class="text-2xl"
      @click="captureSlidesOverview"
    >
      <div class="i-carbon:drop-photo" />
    </IconButton>
  </div>
</template>
