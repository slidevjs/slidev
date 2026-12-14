<script setup lang="ts">
import { useEventListener } from '@vueuse/core'
import { computed, ref, watch, watchEffect } from 'vue'
import { createFixedClicks } from '../composables/useClicks'
import { useNav } from '../composables/useNav'
import { CLICKS_MAX } from '../constants'
import { pathPrefix } from '../env'
import { formatGridCoord, getGridColumns } from '../logic/grid'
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

const gridColumns = computed(() => hasGrid.value
  ? getGridColumns(slides.value)
  : [])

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

const horizontalPadding = computed(() => Math.min(64, Math.max(20, windowSize.width.value * 0.05)) * 2)
const gap = computed(() => xs.value ? 16 : 32)
const cardWidth = computed(() => {
  const available = windowSize.width.value - horizontalPadding.value
  if (xs.value)
    return Math.max(200, Math.floor(available - (hasGrid.value ? 24 : 28)))
  else if (sm.value)
    return Math.max(180, Math.floor((available - gap.value) / 2 - (hasGrid.value ? 16 : 24)))
  return 300
})

watch([showOverview, currentOverviewPage], () => {
  if (showOverview.value)
    cards.get(currentOverviewPage.value)?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
}, { flush: 'post' })

const rowCount = computed(() => {
  return Math.max(1, Math.floor((windowSize.width.value - horizontalPadding.value) / (cardWidth.value + gap.value)))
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
    leave-active-class="duration-200 ease-in pointer-events-none"
    leave-to-class="opacity-0 scale-102 !backdrop-blur-0px"
  >
    <div
      v-if="showOverview"
      class="quick-overview-container fixed left-0 right-0 top-0 z-modal bg-main !bg-opacity-75 backdrop-blur-5px select-none"
      :class="hasGrid ? 'overflow-auto' : 'overflow-y-auto'"
      @click="close"
    >
      <div
        v-if="hasGrid"
        class="flex items-start gap-6 w-max"
      >
        <div
          v-for="(colSlides, colIdx) of gridColumns"
          :key="colIdx"
          class="overview-grid-column flex flex-col shrink-0 p-2.5 rounded-lg border"
          :class="colSlides.length > 1 ? 'bg-gray-400/5 border-main' : 'border-transparent'"
        >
          <template
            v-for="(route, rowIdx) of colSlides"
            :key="route.no"
          >
            <div
              v-if="rowIdx > 0"
              class="h-4 w-px bg-gray-400/40 mx-auto my-0.5"
            />
            <div
              :ref="el => el ? cards.set(route.no, el as HTMLElement) : cards.delete(route.no)"
              class="relative"
              :data-grid-col="colIdx + 1"
              :data-grid-row="rowIdx + 1"
            >
              <div class="flex items-center justify-between px-0.5 mb-1.5 text-xs leading-none">
                <div class="flex items-center gap-1.5">
                  <span
                    class="font-mono tabular-nums"
                    :class="currentOverviewPage === route.no ? 'text-primary font-semibold' : 'op55'"
                  >
                    {{ formatGridCoord(colIdx, rowIdx) }}
                  </span>
                  <span
                    v-if="currentSlideNo === route.no"
                    class="w-1.5 h-1.5 rounded-full bg-primary"
                    title="Current slide"
                  />
                </div>
                <div class="tabular-nums">
                  <template v-if="keyboardBuffer && String(route.no).startsWith(keyboardBuffer)">
                    <span class="text-green font-bold">{{ keyboardBuffer }}</span>
                    <span class="op40">{{ String(route.no).slice(keyboardBuffer.length) }}</span>
                  </template>
                  <span v-else class="op40">
                    {{ route.no }}
                  </span>
                </div>
              </div>
              <div
                class="inline-block border rounded overflow-hidden bg-main hover:border-primary transition cursor-pointer"
                :class="currentOverviewPage === route.no ? 'overview-grid-card-active border-primary' : 'border-main'"
                @click.stop="go(route.no)"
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
            </div>
          </template>
        </div>
      </div>
      <div
        v-else
        class="grid gap-y-4 gap-x-4 sm:gap-x-8 w-full"
        :style="`grid-template-columns: repeat(auto-fit,minmax(${cardWidth}px,1fr))`"
      >
        <div
          v-for="(route, idx) of slides"
          :key="route.no"
          :ref="el => el ? cards.set(route.no, el as HTMLElement) : cards.delete(route.no)"
          class="relative"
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
    class="quick-overview-actions fixed z-modal text-gray-400 flex flex-row sm:flex-col items-center gap-1 sm:gap-2"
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

<style scoped>
.quick-overview-container {
  height: 100vh;
  height: calc(var(--vh, 1vh) * 100);
  height: 100dvh;
  padding-inline: clamp(1.25rem, 5vw, 4rem);
  padding-block: clamp(3.5rem, 7vh, 5rem) clamp(2rem, 5vh, 5rem);
}

.quick-overview-actions {
  top: max(0.75rem, env(safe-area-inset-top));
  right: max(0.75rem, env(safe-area-inset-right));
}

.overview-grid-card-active {
  box-shadow:
    0 0 0 1px var(--slidev-theme-primary),
    0 4px 14px -2px rgb(0 0 0 / 0.14);
}
</style>
