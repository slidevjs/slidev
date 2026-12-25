<script setup lang="ts">
import { sharedState } from '../state/shared'
</script>

<template>
  <div
    v-if="sharedState.cursor?.style === 'cursor'"
    class="absolute top-0 left-0 right-0 bottom-0 pointer-events-none text-xl"
  >
    <svg
      viewBox="0 0 256 256"
      width="1.2em"
      height="1.2em"
      aria-hidden="true"
      class="absolute stroke-white dark:stroke-black"
      :style="{
        left: `${sharedState.cursor.x}%`,
        top: `${sharedState.cursor.y}%`,
        strokeWidth: 16,
      }"
    >
      <path
        fill="currentColor"
        d="m220.49 207.8l-12.69 12.69a12 12 0 0 1-17 0l-56.57-56.57L115 214.08l-.13.33a15.84 15.84 0 0 1-14.61 9.59h-.78a15.82 15.82 0 0 1-14.41-11L32.8 52.92A15.95 15.95 0 0 1 52.92 32.8L213 85.07a16 16 0 0 1 1.41 29.8l-.33.13l-50.16 19.27l56.57 56.56a12 12 0 0 1 0 16.97"
      />
    </svg>
  </div>
</template>
