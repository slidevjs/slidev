<script setup lang="ts">
import { useHead } from '@unhead/vue'
import { useLocalStorage } from '@vueuse/core'
import { computed, ref, watch } from 'vue'
import { createClicksContextBase } from '../composables/useClicks'
import { useNav } from '../composables/useNav'
import { slidesTitle } from '../env'
import ClicksSlider from '../internals/ClicksSlider.vue'
import CurrentProgressBar from '../internals/CurrentProgressBar.vue'
import IconButton from '../internals/IconButton.vue'
import Modal from '../internals/Modal.vue'
import NoteDisplay from '../internals/NoteDisplay.vue'
import SegmentControl from '../internals/SegmentControl.vue'
import TimerBar from '../internals/TimerBar.vue'
import { fullscreen } from '../state'
import { sharedState } from '../state/shared'

useHead({ title: `Notes - ${slidesTitle}` })

const { slides, total } = useNav()
const { isFullscreen, toggle: toggleFullscreen } = fullscreen

const scroller = ref<HTMLDivElement>()
const fontSize = useLocalStorage('slidev-notes-font-size', 18)
const notesMode = useLocalStorage<'rendered' | 'source'>('slidev-presenter-notes-mode', 'rendered')
const pageNo = computed(() => sharedState.page)
const showHelp = ref(false)
const currentRoute = computed(() => slides.value.find(i => i.no === pageNo.value))

watch(pageNo, () => {
  scroller.value?.scrollTo({ left: 0, top: 0, behavior: 'smooth' })
  window.scrollTo({ left: 0, top: 0, behavior: 'smooth' })
})

function increaseFontSize() {
  fontSize.value = fontSize.value + 1
}

function decreaseFontSize() {
  fontSize.value = Math.max(12, fontSize.value - 1)
}

const clicksContext = computed(() => {
  const clicks = sharedState.clicks
  const total = sharedState.clicksTotal
  return createClicksContextBase(ref(clicks), undefined, total)
})
</script>

<template>
  <Modal v-model="showHelp" class="px-6 py-4 flex flex-col gap-2">
    <div class="flex gap-2 text-xl">
      <div class="i-carbon:information my-auto" /> Help
    </div>
    <div class="prose dark:prose-invert">
      <p>This is the hands-free live notes viewer.</p>
      <p>It's designed to be used in a separate view or device. The progress is controlled by and auto synced with the main presenter or slide.</p>
    </div>
    <div class="flex my-1">
      <button class="slidev-form-button" @click="showHelp = false">
        Close
      </button>
    </div>
  </Modal>
  <div class="h-full flex flex-col">
    <CurrentProgressBar :clicks-context="clicksContext" :current="pageNo" />
    <TimerBar />
    <div
      ref="scroller"
      class="notes-scroller flex-auto h-full overflow-auto"
      :style="{ fontSize: `${fontSize}px` }"
    >
      <div class="max-w-4xl mx-auto">
        <NoteDisplay
          :note="currentRoute?.meta.slide.note"
          :note-html="currentRoute?.meta.slide.noteHTML"
          :mode="__DEV__ ? notesMode : 'rendered'"
          :placeholder="`No notes for Slide ${pageNo}.`"
          :clicks-context="clicksContext"
          :auto-scroll="true"
        />
      </div>
    </div>
    <div class="flex-none border-t border-main" px3 py2>
      <ClicksSlider :clicks-context="clicksContext" readonly />
    </div>
    <div class="flex-none border-t border-main pb-[env(safe-area-inset-bottom)]">
      <div class="flex flex-wrap gap-0.5 sm:gap-1 items-center px-3 sm:px-6 py-2 sm:py-3">
        <IconButton :title="isFullscreen ? 'Close fullscreen' : 'Enter fullscreen'" @click="toggleFullscreen">
          <div v-if="isFullscreen" class="i-carbon:minimize" />
          <div v-else class="i-carbon:maximize" />
        </IconButton>
        <IconButton title="Increase font size" @click="increaseFontSize">
          <div class="i-carbon:zoom-in" />
        </IconButton>
        <IconButton title="Decrease font size" @click="decreaseFontSize">
          <div class="i-carbon:zoom-out" />
        </IconButton>
        <IconButton title="Edit notes" to="/notes-edit" target="_blank">
          <div class="i-carbon:edit" />
        </IconButton>
        <IconButton title="Help" class="rounded-full" @click="showHelp = true">
          <div class="i-carbon:help" />
        </IconButton>
        <div class="flex-auto" />
        <SegmentControl
          v-if="__DEV__"
          v-model="notesMode"
          class="mr-1 sm:mr-2 shrink-0"
          :options="[
            { label: 'Rendered', value: 'rendered' },
            { label: 'Source', value: 'source' },
          ]"
        />
        <div class="px-1.5 sm:px-2 my-auto whitespace-nowrap shrink-0 tabular-nums">
          <span class="text-base sm:text-lg">{{ pageNo }}</span>
          <span class="opacity-50 text-sm"> / {{ total }}</span>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.notes-scroller {
  padding: clamp(0.75rem, 2.5vw, 1.5rem) clamp(1rem, 4vw, 2rem);
}
</style>
