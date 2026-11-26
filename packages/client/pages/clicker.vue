<script setup lang="ts">
import { useHead } from '@unhead/vue'
import { slidesTitle } from '../env'

useHead({ title: `Clicker - ${slidesTitle}` })
</script>

<template>
  <div
    class="fixed inset-0 h-full w-full flex flex-col bg-main text-main select-none overflow-hidden touch-manipulation"
    @contextmenu.prevent=""
  >
    <!-- Top Bar: Deck info & Status -->
    <header class="flex items-center justify-between px-4 py-3 border-b border-main/10 bg-main text-xs opacity-75">
      <div class="flex items-center gap-2 truncate">
        <span class="i-carbon:game-console text-base text-primary shrink-0" />
        <span class="font-medium truncate">{{ slidesTitle }}</span>
      </div>
      <div class="flex items-center gap-2 shrink-0 font-mono text-xs">
        <span class="px-2 py-0.5 rounded bg-gray:10 border border-main/10">Slide 1 / --</span>
      </div>
    </header>

    <!-- Main Touch Control Area -->
    <main class="flex-1 flex flex-col p-3 gap-3">
      <!-- Upper Section: Previous (Secondary action, ~35% height) -->
      <button
        type="button"
        class="h-35/100 w-full flex flex-col items-center justify-center gap-1 rounded-2xl bg-gray:10 hover:bg-gray:15 active:bg-gray:25 border border-main/15 transition-colors cursor-pointer select-none"
      >
        <div class="i-carbon:arrow-up text-3xl opacity-60" />
        <span class="text-sm font-semibold uppercase tracking-wider opacity-60">Previous</span>
      </button>

      <!-- Lower Section: Next (Primary action, ~65% height) -->
      <button
        type="button"
        class="h-65/100 w-full flex flex-col items-center justify-center gap-2 rounded-2xl bg-primary text-white shadow-lg active:brightness-90 transition-all cursor-pointer select-none"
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
