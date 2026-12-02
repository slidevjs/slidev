<script setup lang="ts">
import { useHead } from '@unhead/vue'
import { clamp, useEventListener } from '@vueuse/core'
import { computed, ref } from 'vue'
import { useNav } from '../composables/useNav'
import { useTimer } from '../composables/useTimer'
import { useWakeLock } from '../composables/useWakeLock'
import { slidesTitle } from '../env'
import NoteDisplay from '../internals/NoteDisplay.vue'
import { patch, sharedState } from '../state/shared'

useHead({ title: `Clicker - ${slidesTitle}` })

// Keep mobile screen awake throughout the presentation
if (__SLIDEV_FEATURE_WAKE_LOCK__)
  useWakeLock()

const { slides, total, getPrimaryClicks } = useNav()
const { timer } = useTimer()

// Reactive state synchronized across all devices
const pageNo = computed(() => clamp(sharedState.page || 1, 1, Math.max(1, total.value)))
const clicks = computed(() => sharedState.clicks || 0)

const currentRoute = computed(() => slides.value.find(i => i.no === pageNo.value))
const currentTitle = computed(() => currentRoute.value?.meta?.slide?.title || slidesTitle)

const nextRoute = computed(() => slides.value.find(i => i.no === pageNo.value + 1))
const nextTitle = computed(() => nextRoute.value?.meta?.slide?.title)

const clicksTotal = computed(() => (currentRoute.value
  ? getPrimaryClicks(currentRoute.value).total
  : 0))

const hasNext = computed(() => pageNo.value < total.value || clicks.value < clicksTotal.value)
const hasPrev = computed(() => pageNo.value > 1 || clicks.value > 0)

// Speaker notes preview drawer state
const showNotes = ref(false)
const currentNote = computed(() => currentRoute.value?.meta?.slide?.note)
const currentNoteHtml = computed(() => currentRoute.value?.meta?.slide?.noteHTML)

// Progress percentage across all slides
const progressPercent = computed(() => (total.value > 0
  ? (pageNo.value / total.value) * 100
  : 0))

// Debounce to prevent accidental double-tap skips on mobile screens
let lastActionTime = 0
function canAct(): boolean {
  const now = Date.now()
  if (now - lastActionTime < 150)
    return false
  lastActionTime = now
  return true
}

// Tactile vibration feedback for blind clicking
function vibrate(pattern: number | number[] = 40) {
  try {
    navigator.vibrate?.(pattern)
  }
  catch {}
}

function notifyUpdate() {
  patch('lastUpdate', {
    id: `clicker_${Date.now()}`,
    type: 'clicker',
    time: Date.now(),
  })
}

function next() {
  if (!canAct() || !hasNext.value)
    return

  vibrate(40)

  if (clicks.value < clicksTotal.value) {
    patch('clicks', clicks.value + 1)
  }
  else if (pageNo.value < total.value) {
    patch('page', pageNo.value + 1)
    patch('clicks', 0)
  }
  notifyUpdate()
}

function prev() {
  if (!canAct() || !hasPrev.value)
    return

  vibrate([25, 25, 25])

  if (clicks.value > 0) {
    patch('clicks', clicks.value - 1)
  }
  else if (pageNo.value > 1) {
    const prevSlideRoute = slides.value.find(i => i.no === pageNo.value - 1)
    const prevClicks = prevSlideRoute
      ? getPrimaryClicks(prevSlideRoute).total
      : 0
    patch('page', pageNo.value - 1)
    patch('clicks', prevClicks)
  }
  notifyUpdate()
}

// Keyboard and Bluetooth clicker remote support
useEventListener('keydown', (e: KeyboardEvent) => {
  if (e.ctrlKey || e.metaKey || e.altKey || e.repeat)
    return

  const target = e.target as HTMLElement | null
  if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
    return

  if (e.key === 'ArrowRight' || e.key === 'PageDown' || e.key === 'ArrowDown') {
    e.preventDefault()
    next()
  }
  else if (e.key === 'ArrowLeft' || e.key === 'PageUp' || e.key === 'ArrowUp') {
    e.preventDefault()
    prev()
  }
  else if (e.key === ' ') {
    e.preventDefault()
    if (e.shiftKey)
      prev()
    else
      next()
  }
})
</script>

<template>
  <div
    class="fixed inset-0 h-full w-full flex flex-col bg-main text-main select-none overflow-hidden touch-manipulation"
    @contextmenu.prevent=""
  >
    <!-- Top Progress Bar Indicator -->
    <div class="w-full h-1 bg-gray:15">
      <div
        class="h-full bg-primary transition-all duration-300"
        :style="{ width: `${progressPercent}%` }"
      />
    </div>

    <!-- Header Status Bar -->
    <header class="flex items-center justify-between px-3 py-2 border-b border-main/10 bg-main text-xs opacity-90">
      <div class="flex items-center gap-2 truncate pr-2">
        <span class="i-carbon:game-console text-base text-primary shrink-0" />
        <span class="font-medium truncate">{{ currentTitle }}</span>
      </div>

      <div class="flex items-center gap-2 shrink-0">
        <!-- Elapsed Timer -->
        <div class="flex items-center gap-1 px-1.5 py-0.5 rounded bg-gray:10 border border-main/10 font-mono text-11px">
          <span class="i-carbon:time text-xs opacity-60" />
          <span>{{ timer.m }}:{{ timer.s }}</span>
        </div>

        <!-- Slide Counter Badge -->
        <span class="px-2 py-0.5 rounded bg-gray:10 border border-main/10 font-mono text-xs font-bold">
          {{ pageNo }}/{{ total }}
          <span v-if="clicksTotal > 0" class="opacity-60 font-normal">({{ clicks }}/{{ clicksTotal }})</span>
        </span>

        <!-- Notes Toggle Button -->
        <button
          type="button"
          class="flex items-center gap-1 px-2 py-1 rounded border border-main/10 transition-colors cursor-pointer text-xs"
          :class="showNotes ? 'bg-primary text-white border-primary' : 'bg-gray:10 hover:bg-gray:15'"
          @click="showNotes = !showNotes"
        >
          <span class="i-carbon:catalog text-xs" />
          <span class="hidden xs:inline">Notes</span>
        </button>
      </div>
    </header>

    <!-- Collapsible Speaker Notes Drawer -->
    <div
      v-if="showNotes"
      class="max-h-35vh p-3 border-b border-main/15 bg-main/95 backdrop-blur overflow-y-auto text-xs transition-all animate-fade-in"
    >
      <div class="flex items-center justify-between mb-1.5 opacity-60 uppercase font-semibold text-10px tracking-wider">
        <span>Speaker Notes (Slide {{ pageNo }})</span>
        <button
          type="button"
          aria-label="Close speaker notes"
          class="i-carbon:close text-sm hover:opacity-100"
          @click="showNotes = false"
        />
      </div>
      <NoteDisplay :note-html="currentNoteHtml" :note="currentNote" />
    </div>

    <!-- Main Touch Control Area -->
    <main class="flex-1 flex flex-col p-3 gap-3">
      <!-- Upper Section: Previous (Secondary action, ~32% height) -->
      <button
        type="button"
        :disabled="!hasPrev"
        class="h-32/100 w-full flex flex-col items-center justify-center gap-1 rounded-2xl bg-gray:10 border border-main/15 transition-all select-none"
        :class="hasPrev ? 'hover:bg-gray:15 active:bg-gray:25 cursor-pointer' : 'opacity-30 cursor-not-allowed'"
        @click="prev"
      >
        <div class="i-carbon:arrow-up text-3xl" :class="hasPrev ? 'opacity-70' : 'opacity-30'" />
        <span class="text-xs font-semibold uppercase tracking-wider" :class="hasPrev ? 'opacity-70' : 'opacity-30'">
          Previous
        </span>
      </button>

      <!-- Lower Section: Next (Primary action, ~68% height) -->
      <button
        type="button"
        :disabled="!hasNext"
        class="h-68/100 w-full flex flex-col items-center justify-center gap-2 rounded-2xl bg-primary text-white shadow-lg transition-all select-none p-4"
        :class="hasNext ? 'active:brightness-90 cursor-pointer' : 'opacity-30 cursor-not-allowed'"
        @click="next"
      >
        <div class="i-carbon:arrow-down text-5xl font-bold" />
        <span class="text-3xl font-bold tracking-wide">Next</span>
        <!-- Optional Next Slide Preview Hint -->
        <span v-if="nextTitle && clicks >= clicksTotal" class="text-xs text-white/80 max-w-80% truncate mt-1">
          Up next: {{ nextTitle }}
        </span>
      </button>
    </main>
  </div>
</template>

<style scoped>
div,
button {
  touch-action: manipulation;
  -webkit-touch-callout: none;
  -webkit-user-select: none;
  user-select: none;
}
</style>
