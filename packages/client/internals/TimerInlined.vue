<script setup lang="ts">
import { computed } from 'vue'
import { useTimer } from '../composables/useTimer'

const props = defineProps<{ clock?: ReturnType<typeof useTimer> }>()
const { status, percentage, mode, timer, reset, toggle } = props.clock ?? useTimer()

const color = computed(() => {
  if (status.value === 'stopped')
    return 'op50'
  if (status.value === 'paused')
    return 'text-blue6 dark:text-blue3'

  if (percentage.value > 100)
    return 'text-red6 dark:text-red3'
  else if (percentage.value > 80)
    return 'text-yellow6 dark:text-yellow3'
  else
    return 'text-green6 dark:text-green3'
})
</script>

<template>
  <div
    class="group flex items-center justify-center pl-2 sm:pl-4 shrink-0 whitespace-nowrap select-none"
    :class="color"
  >
    <div class="w-22px cursor-pointer shrink-0">
      <div
        class="group-hover:hidden text-xl sm:text-2xl"
        :class="mode === 'countdown' ? 'i-carbon:timer' : 'i-carbon:time'"
      />
      <div class="group-not-hover:hidden flex flex-col items-center">
        <div class="relative op-80 hover:op-100" @click="toggle">
          <div v-if="status === 'running'" class="i-carbon:pause text-lg" />
          <div v-else class="i-carbon:play" />
        </div>
        <div class="op-80 hover:op-100" @click="reset">
          <div class="i-carbon:renew" />
        </div>
      </div>
    </div>
    <div class="timer-digits px-1.5 sm:px-3 my-auto font-mono tabular-nums whitespace-nowrap">
      <template v-if="timer.h">
        <span>{{ timer.h }}</span>
        <span op50>:</span>
      </template>
      <span>{{ timer.m }}</span>
      <span op50>:</span>
      <span>{{ timer.s }}</span>
    </div>
  </div>
</template>

<style scoped>
.timer-digits {
  font-size: clamp(1.125rem, 3vw, 1.875rem);
}
</style>
