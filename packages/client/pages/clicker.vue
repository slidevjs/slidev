<script setup lang="ts">
import { clamp } from '@antfu/utils'
import { useHead } from '@unhead/vue'
import { useEventListener } from '@vueuse/core'
import { computed, ref } from 'vue'
import { createClicksContextBase } from '../composables/useClicks'
import { useNav } from '../composables/useNav'
import { useTimer } from '../composables/useTimer'
import { useWakeLock } from '../composables/useWakeLock'
import { CLICKS_MAX } from '../constants'
import { configs, slidesTitle } from '../env'
import NoteDisplay from '../internals/NoteDisplay.vue'
import { makeId } from '../logic/utils'
import { patch, sharedState } from '../state/shared'

useHead({ title: `Clicker - ${slidesTitle}` })

if (__SLIDEV_FEATURE_WAKE_LOCK__)
  useWakeLock()

const id = `${location.origin}_${makeId()}`

const { slides, total } = useNav()
const { status: timerStatus, timer, toggle: toggleTimer } = useTimer()

const pageNo = computed(() => clamp(sharedState.page || 1, 1, Math.max(1, slides.value.length)))
const currentRoute = computed(() => slides.value[pageNo.value - 1])
const nextRoute = computed(() => slides.value[pageNo.value])
const slide = computed(() => currentRoute.value?.meta.slide)

const currentTitle = computed(() => slide.value?.title || slidesTitle)
const nextTitle = computed(() => nextRoute.value?.meta.slide?.title)

const clicksStart = computed(() => slide.value?.frontmatter.clicksStart ?? 0)
const clicksTotal = computed(() => Math.max(0, currentRoute.value?.meta.clicks ?? sharedState.clicksTotal ?? 0))
const clicks = computed(() => clamp(sharedState.clicks || 0, clicksStart.value, Math.max(clicksStart.value, clicksTotal.value)))

const hasNext = computed(() => pageNo.value < slides.value.length || clicks.value < clicksTotal.value)
const hasPrev = computed(() => pageNo.value > 1 || clicks.value > clicksStart.value)

const showNotes = ref(false)
const hasNotes = computed(() => Boolean(slide.value?.note || slide.value?.noteHTML))
const notesClicksContext = computed(() =>
  createClicksContextBase(ref(clicks.value), clicksStart.value, clicksTotal.value),
)

let lastAdvance = Number.NEGATIVE_INFINITY
function acceptAdvance() {
  const interval = configs.advanceDebounce
  if (!Number.isFinite(interval) || interval <= 0)
    return true
  const now = performance.now()
  if (now - lastAdvance < interval)
    return false
  lastAdvance = now
  return true
}

function vibrate(pattern: number | number[]) {
  try {
    navigator.vibrate?.(pattern)
  }
  catch {}
}

function broadcast(page: number, nextClicks: number, nextClicksTotal?: number) {
  patch('page', page)
  patch('clicks', nextClicks)
  if (nextClicksTotal !== undefined)
    patch('clicksTotal', nextClicksTotal)
  patch('lastUpdate', {
    id,
    type: 'presenter',
    time: Date.now(),
  })
}

function next() {
  if (!hasNext.value || !acceptAdvance())
    return

  vibrate(30)

  if (clicks.value < clicksTotal.value) {
    broadcast(pageNo.value, clicks.value + 1)
  }
  else if (pageNo.value < slides.value.length) {
    const nextStart = nextRoute.value?.meta.slide?.frontmatter.clicksStart ?? 0
    const nextTotal = nextRoute.value?.meta.clicks ?? 0
    broadcast(pageNo.value + 1, nextStart, nextTotal)
  }
}

function prev() {
  if (!hasPrev.value)
    return

  lastAdvance = Number.NEGATIVE_INFINITY
  vibrate([20, 20, 20])

  if (clicks.value > clicksStart.value) {
    broadcast(pageNo.value, clicks.value - 1)
  }
  else if (pageNo.value > 1) {
    const prevTotal = slides.value[pageNo.value - 2]?.meta.clicks
    broadcast(pageNo.value - 1, prevTotal ?? CLICKS_MAX, prevTotal ?? 0)
  }
}

useEventListener('keydown', (e: KeyboardEvent) => {
  if (e.ctrlKey || e.metaKey || e.altKey || e.repeat)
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
    class="clicker-root fixed inset-0 h-dvh w-full flex flex-col bg-main text-main font-sans select-none overflow-hidden touch-manipulation pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]"
    @contextmenu.prevent
  >
    <div class="w-full h-1 bg-active shrink-0">
      <div
        class="h-full bg-primary transition-all duration-300"
        :style="{ width: `${total > 0 ? (pageNo / total) * 100 : 0}%` }"
      />
    </div>

    <header class="flex items-center justify-between gap-2 px-3 py-2.5 border-b border-main bg-main text-xs shrink-0">
      <div class="flex items-center gap-2 min-w-0">
        <span class="i-carbon:touch-1 text-base text-primary shrink-0" />
        <span class="font-medium truncate">{{ currentTitle }}</span>
      </div>

      <div class="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          class="flex items-center gap-1 px-2 py-1 rounded-md border border-main bg-active font-mono text-11px cursor-pointer transition-colors hover:bg-gray-400/20"
          :class="{
            'text-green6 dark:text-green3': timerStatus === 'running',
            'text-blue6 dark:text-blue3': timerStatus === 'paused',
          }"
          :title="timerStatus === 'running' ? 'Pause timer' : 'Start timer'"
          aria-label="Toggle timer"
          @click="toggleTimer"
        >
          <span
            class="text-xs op-70"
            :class="timerStatus === 'running' ? 'i-carbon:pause' : 'i-carbon:time'"
          />
          <span>{{ timer.h ? `${timer.h}:` : '' }}{{ timer.m }}:{{ timer.s }}</span>
        </button>

        <span class="px-2 py-1 rounded-md bg-active border border-main font-mono text-xs font-semibold tabular-nums">
          {{ pageNo }}/{{ total }}<span v-if="clicksTotal > 0" class="op-60 font-normal"> ({{ clicks }}/{{ clicksTotal }})</span>
        </span>

        <button
          type="button"
          class="relative flex items-center justify-center p-1.5 rounded-md border transition-colors cursor-pointer"
          :class="showNotes ? 'bg-primary text-white border-primary' : 'bg-active border-main hover:bg-gray-400/20'"
          :aria-expanded="showNotes"
          aria-label="Toggle speaker notes"
          title="Speaker notes"
          @click="showNotes = !showNotes"
        >
          <span class="i-carbon:catalog text-sm" />
          <span
            v-if="hasNotes && !showNotes"
            class="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-primary"
          />
        </button>
      </div>
    </header>

    <section
      v-if="showNotes"
      class="max-h-35vh px-4 py-3 border-b border-main bg-main overflow-y-auto text-sm shrink-0 select-text"
    >
      <div class="flex items-center justify-between mb-1.5 op-60 uppercase font-semibold text-10px tracking-wider select-none">
        <span>Speaker Notes · Slide {{ pageNo }}</span>
        <button
          type="button"
          aria-label="Close speaker notes"
          class="i-carbon:close text-sm op-75 hover:op-100 cursor-pointer"
          @click="showNotes = false"
        />
      </div>
      <NoteDisplay
        :note-html="slide?.noteHTML"
        :note="slide?.note"
        :placeholder="`No notes for Slide ${pageNo}.`"
        :clicks-context="notesClicksContext"
        :auto-scroll="true"
      />
    </section>

    <main class="flex-1 min-h-0 flex flex-col p-3 gap-3">
      <button
        type="button"
        :disabled="!hasPrev"
        class="flex-1 min-h-0 w-full flex flex-col items-center justify-center gap-1.5 rounded-2xl bg-active border border-main transition-colors select-none"
        :class="hasPrev ? 'hover:bg-gray-400/15 active:bg-gray-400/25 cursor-pointer' : 'op-35 cursor-not-allowed'"
        @click="prev"
      >
        <div class="i-carbon:arrow-left text-2xl op-75" />
        <span class="text-xs font-semibold uppercase tracking-wider op-75">
          Previous
        </span>
      </button>

      <button
        type="button"
        :disabled="!hasNext"
        class="flex-[2] min-h-0 w-full flex flex-col items-center justify-center gap-2 rounded-2xl bg-primary text-white shadow-md transition-all select-none p-4"
        :class="hasNext ? 'active:brightness-90 cursor-pointer' : 'op-35 cursor-not-allowed'"
        @click="next"
      >
        <div class="i-carbon:arrow-right text-5xl" />
        <span class="text-3xl font-bold tracking-wide">Next</span>
        <span v-if="clicks < clicksTotal" class="text-xs text-white/90 font-medium mt-1">
          Click {{ clicks + 1 }} of {{ clicksTotal }}
        </span>
        <span v-else-if="nextTitle" class="text-xs text-white/90 max-w-80% truncate mt-1">
          Up next: {{ nextTitle }}
        </span>
      </button>
    </main>
  </div>
</template>

<style scoped>
.clicker-root {
  -webkit-touch-callout: none;
}
</style>
