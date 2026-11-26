<script setup lang="ts">
import { useHead } from '@unhead/vue'
import { computed } from 'vue'
import { useNav } from '../composables/useNav'
import { slidesTitle } from '../env'
import { patch, sharedState } from '../state/shared'

useHead({ title: `Clicker - ${slidesTitle}` })

const { slides, total, getPrimaryClicks } = useNav()

const pageNo = computed(() => sharedState.page || 1)
const clicks = computed(() => sharedState.clicks || 0)
const currentRoute = computed(() => slides.value.find(i => i.no === pageNo.value))
const clicksTotal = computed(() => (currentRoute.value
  ? getPrimaryClicks(currentRoute.value).total
  : 0))

const hasNext = computed(() => pageNo.value < total.value || clicks.value < clicksTotal.value)
const hasPrev = computed(() => pageNo.value > 1 || clicks.value > 0)

function notifyUpdate() {
  patch('lastUpdate', {
    id: `clicker_${Date.now()}`,
    type: 'presenter',
    time: Date.now(),
  })
}

function next() {
  if (!hasNext.value)
    return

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
  if (!hasPrev.value)
    return

  if (clicks.value > 0) {
    patch('clicks', clicks.value - 1)
  }
  else if (pageNo.value > 1) {
    const prevRoute = slides.value.find(i => i.no === pageNo.value - 1)
    const prevClicks = prevRoute
      ? getPrimaryClicks(prevRoute).total
      : 0
    patch('page', pageNo.value - 1)
    patch('clicks', prevClicks)
  }
  notifyUpdate()
}
</script>

<template>
  <div
    class="fixed inset-0 h-full w-full flex flex-col bg-main text-main select-none overflow-hidden touch-manipulation"
    @contextmenu.prevent=""
  >
    <!-- Top Bar: Deck info & Status -->
    <header class="flex items-center justify-between px-4 py-3 border-b border-main/10 bg-main text-xs opacity-85">
      <div class="flex items-center gap-2 truncate">
        <span class="i-carbon:game-console text-base text-primary shrink-0" />
        <span class="font-medium truncate">{{ slidesTitle }}</span>
      </div>
      <div class="flex items-center gap-2 shrink-0 font-mono text-xs">
        <span class="px-2 py-0.5 rounded bg-gray:10 border border-main/10">
          Slide {{ pageNo }} / {{ total }}
          <span v-if="clicksTotal > 0" class="opacity-60 text-10px">
            (click {{ clicks }}/{{ clicksTotal }})
          </span>
        </span>
      </div>
    </header>

    <!-- Main Touch Control Area -->
    <main class="flex-1 flex flex-col p-3 gap-3">
      <!-- Upper Section: Previous (Secondary action, ~35% height) -->
      <button
        type="button"
        :disabled="!hasPrev"
        class="h-35/100 w-full flex flex-col items-center justify-center gap-1 rounded-2xl bg-gray:10 border border-main/15 transition-all select-none"
        :class="hasPrev ? 'hover:bg-gray:15 active:bg-gray:25 cursor-pointer' : 'opacity-30 cursor-not-allowed'"
        @click="prev"
      >
        <div class="i-carbon:arrow-up text-3xl" :class="hasPrev ? 'opacity-70' : 'opacity-30'" />
        <span class="text-sm font-semibold uppercase tracking-wider" :class="hasPrev ? 'opacity-70' : 'opacity-30'">
          Previous
        </span>
      </button>

      <!-- Lower Section: Next (Primary action, ~65% height) -->
      <button
        type="button"
        :disabled="!hasNext"
        class="h-65/100 w-full flex flex-col items-center justify-center gap-2 rounded-2xl bg-primary text-white shadow-lg transition-all select-none"
        :class="hasNext ? 'active:brightness-90 cursor-pointer' : 'opacity-30 cursor-not-allowed'"
        @click="next"
      >
        <div class="i-carbon:arrow-down text-5xl font-bold" />
        <span class="text-2xl font-bold tracking-wide">Next</span>
      </button>
    </main>
  </div>
</template>

<style scoped>
div {
  touch-action: manipulation;
  -webkit-touch-callout: none;
  -webkit-user-select: none;
  user-select: none;
}
</style>
