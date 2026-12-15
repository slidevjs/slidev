<script setup lang="ts">
import { computed, ref, shallowRef } from 'vue'
import CustomNavControls from '#slidev/custom-nav-controls'
import { useDrawings } from '../composables/useDrawings'
import { useNav } from '../composables/useNav'
import { configs } from '../env'
import { isColorSchemaConfigured, isDark, toggleDark } from '../logic/dark'
import { formatGridCoord } from '../logic/grid'
import { activeElement, breakpoints, cursorStyle, fullscreen, hasViewerCssFilter, presenterLayout, showEditor, showInfoDialog, showPresenterCursor, toggleOverview, togglePresenterCursor, togglePresenterLayout } from '../state'
import { downloadPDF } from '../utils'
import IconButton from './IconButton.vue'
import MenuButton from './MenuButton.vue'
import Settings from './Settings.vue'
import SyncControls from './SyncControls.vue'

import VerticalDivider from './VerticalDivider.vue'

const props = defineProps({
  persist: {
    default: false,
  },
})

const {
  currentSlideNo,
  hasNext,
  hasPrev,
  hasGrid,
  currentGridCol,
  currentGridRow,
  hasLeft,
  hasRight,
  hasUp,
  hasDown,
  isEmbedded,
  isPresenter,
  isPresenterAvailable,
  next,
  prev,
  goLeft,
  goRight,
  goUp,
  goDown,
  total,
  enterPresenter,
  exitPresenter,
} = useNav()

const currentGridCoord = computed(() => formatGridCoord(currentGridCol.value, currentGridRow.value))
const {
  brush,
  drawingEnabled,
} = useDrawings()

const md = breakpoints.smaller('md')
const { isFullscreen, toggle: toggleFullscreen } = fullscreen

const root = ref<HTMLDivElement>()
function onMouseLeave() {
  if (root.value && activeElement.value && root.value.contains(activeElement.value))
    activeElement.value.blur()
}

const barStyle = computed(() => props.persist
  ? 'text-$slidev-controls-foreground bg-transparent pb-[max(0.25rem,env(safe-area-inset-bottom))]'
  : 'rounded-md bg-main shadow-xl border border-main')

const RecordingControls = shallowRef<any>()
if (__SLIDEV_FEATURE_RECORD__)
  import('./RecordingControls.vue').then(v => RecordingControls.value = v.default)
</script>

<template>
  <nav ref="root" class="flex flex-col max-w-full">
    <div
      class="flex flex-wrap-reverse items-center text-lg sm:text-xl gap-0 sm:gap-0.5 p-1 lg:p-2"
      :class="barStyle"
      @mouseleave="onMouseLeave"
    >
      <IconButton v-if="!isEmbedded" :title="isFullscreen ? 'Close fullscreen' : 'Enter fullscreen'" @click="toggleFullscreen">
        <div v-if="isFullscreen" class="i-carbon:minimize" />
        <div v-else class="i-carbon:maximize" />
      </IconButton>
      <template v-if="hasGrid">
        <IconButton :disabled="!hasLeft" title="Previous column" @click="goLeft">
          <div class="i-carbon:arrow-left" />
        </IconButton>
        <IconButton :disabled="!hasRight" title="Next column" @click="goRight">
          <div class="i-carbon:arrow-right" />
        </IconButton>
        <IconButton :disabled="!hasUp" title="Previous nested slide" @click="goUp">
          <div class="i-carbon:arrow-up" />
        </IconButton>
        <IconButton :disabled="!hasDown" title="Next nested slide" @click="goDown">
          <div class="i-carbon:arrow-down" />
        </IconButton>
      </template>
      <template v-else>
        <IconButton :disabled="!hasPrev" title="Go to previous slide" @click="prev">
          <div class="i-carbon:arrow-left" />
        </IconButton>
        <IconButton :disabled="!hasNext" title="Go to next slide" @click="next">
          <div class="i-carbon:arrow-right" />
        </IconButton>
      </template>
      <IconButton v-if="!isEmbedded" title="Show slide overview" @click="toggleOverview()">
        <div class="i-carbon:apps" />
      </IconButton>
      <IconButton
        v-if="!isColorSchemaConfigured"
        :title="isDark ? 'Switch to light mode theme' : 'Switch to dark mode theme'"
        @click="toggleDark()"
      >
        <div v-if="isDark" class="i-carbon-moon" />
        <div v-else class="i-carbon-sun" />
      </IconButton>

      <VerticalDivider class="lt-sm:hidden" />

      <template v-if="!isEmbedded">
        <template v-if="!isPresenter && !md && RecordingControls">
          <RecordingControls />
          <VerticalDivider class="lt-sm:hidden" />
        </template>

        <IconButton
          v-if="isPresenter"
          :title="cursorStyle === 'laser'
            ? (showPresenterCursor ? 'Disable laser pointer' : 'Enable laser pointer')
            : (showPresenterCursor ? 'Hide presenter cursor' : 'Show presenter cursor')"
          :active="showPresenterCursor"
          @click="togglePresenterCursor()"
        >
          <template v-if="cursorStyle === 'laser'">
            <div v-if="showPresenterCursor" class="i-carbon-magic-wand-filled color-red-600 dark:color-red-400" />
            <div v-else class="i-carbon-magic-wand" />
          </template>
          <template v-else>
            <div v-if="showPresenterCursor" class="i-ph-cursor-fill" />
            <div v-else class="i-ph-cursor-duotone" />
          </template>
        </IconButton>
        <IconButton
          v-if="__SLIDEV_FEATURE_DRAWINGS__ && (!configs.drawings.presenterOnly || isPresenter)"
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

        <VerticalDivider class="lt-sm:hidden" />

        <IconButton v-if="isPresenter" title="Play Mode" @click="exitPresenter">
          <div class="i-carbon:presentation-file" />
        </IconButton>
        <IconButton v-if="__SLIDEV_FEATURE_PRESENTER__ && isPresenterAvailable" title="Presenter Mode" @click="enterPresenter">
          <div class="i-carbon:user-speaker" />
        </IconButton>
        <IconButton
          v-if="__DEV__ && __SLIDEV_FEATURE_EDITOR__"
          :title="showEditor ? 'Hide editor' : 'Show editor'"
          class="lt-md:hidden"
          @click="showEditor = !showEditor"
        >
          <div class="i-carbon:text-annotation-toggle" />
        </IconButton>
      </template>

      <template v-if="!__DEV__">
        <IconButton v-if="configs.download" title="Download as PDF" @click="downloadPDF">
          <div class="i-carbon:download" />
        </IconButton>
      </template>

      <template v-if="__SLIDEV_FEATURE_BROWSER_EXPORTER__ && !isEmbedded && !isPresenter">
        <IconButton title="Browser Exporter" to="/export">
          <div class="i-carbon:document-pdf" />
        </IconButton>
      </template>

      <IconButton
        v-if="!isPresenter && configs.info && !isEmbedded"
        title="Show info"
        @click="showInfoDialog = !showInfoDialog"
      >
        <div class="i-carbon:information" />
      </IconButton>

      <template v-if="!isEmbedded">
        <VerticalDivider class="lt-sm:hidden" />

        <IconButton v-if="isPresenter" title="Toggle Presenter Layout" class="aspect-ratio-initial flex items-center" @click="togglePresenterLayout">
          <div class="i-carbon:template" />
          {{ presenterLayout }}
        </IconButton>

        <SyncControls v-if="__SLIDEV_FEATURE_PRESENTER__" />

        <MenuButton>
          <template #button="{ value }">
            <IconButton title="More Options" :active="value">
              <div class="i-carbon:settings-adjust" />
              <div v-if="hasViewerCssFilter" w-2 h-2 bg-primary rounded-full absolute top-0.5 right-0.5 />
            </IconButton>
          </template>
          <template #menu>
            <Settings />
          </template>
        </MenuButton>
      </template>

      <VerticalDivider v-if="!isEmbedded" class="lt-sm:hidden" />

      <div class="px-1.5 sm:px-2 my-auto whitespace-nowrap">
        <span class="text-lg">{{ currentSlideNo }}</span>
        <span class="opacity-50 text-sm"> / {{ total }}</span>
        <span
          v-if="hasGrid"
          class="opacity-60 text-xs ml-1.5 px-1.5 py-0.5 rounded bg-active font-mono tabular-nums align-middle"
          title="Grid position (column.row)"
        >{{ currentGridCoord }}</span>
      </div>

      <CustomNavControls />
    </div>
  </nav>
</template>
