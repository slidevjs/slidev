<script setup lang="ts">
import type { SelectionItem } from '@slidev/client/internals/types.ts'
import type { NoiseSuppressionMode } from './recording'
import FormCheckbox from '@slidev/client/internals/FormCheckbox.vue'
import SegmentControl from '@slidev/client/internals/SegmentControl.vue'
import SelectList from '@slidev/client/internals/SelectList.vue'
import { computed } from 'vue'
import {
  cameras,
  echoCancellation,
  ensureDevicesListPermissions,
  microphones,
  noiseSuppression,
} from './recording'
import { currentCamera, currentMic } from './state'

withDefaults(defineProps<{
  variant?: 'menu' | 'dialog'
}>(), {
  variant: 'menu',
})

const camerasItems = computed<SelectionItem<string>[]>(() => [
  {
    value: 'none',
    display: 'None',
  },
  ...cameras.value.map(i => ({
    value: i.deviceId,
    display: i.label,
  })),
])

const microphonesItems = computed<SelectionItem<string>[]>(() => [
  {
    value: 'none',
    display: 'None',
  },
  ...microphones.value.map(i => ({
    value: i.deviceId,
    display: i.label,
  })),
])

const noiseSuppressionOptions: { label: string, value: NoiseSuppressionMode }[] = [
  { value: 'disabled', label: 'Off' },
  { value: 'browser', label: 'Browser' },
  { value: 'rnnoise', label: 'RNNoise' },
  { value: 'gtcrn', label: 'GTCRN' },
]

const noiseSuppressionHelp: Record<NoiseSuppressionMode, string> = {
  disabled: 'Keep the original microphone signal without suppression.',
  browser: 'Browser built-in suppression. Recommended for most recordings.',
  rnnoise: 'General-purpose suppression for voice and steady background noise.',
  gtcrn: 'Stronger suppression for heavier or changing noise (higher CPU use).',
}

ensureDevicesListPermissions()
</script>

<template>
  <div
    class="devices-selectors text-sm flex flex-col min-w-0"
    :class="variant === 'dialog' ? 'devices-selectors-dialog gap-3.5' : 'gap-2'"
  >
    <SelectList
      v-model="currentCamera"
      title="Camera"
      :items="camerasItems"
    />
    <div v-if="variant === 'menu'" class="h-1px opacity-10 bg-current w-full" />
    <SelectList
      v-model="currentMic"
      title="Microphone"
      :items="microphonesItems"
    />
    <div
      class="h-1px w-full"
      :class="variant === 'dialog' ? 'border-t border-main' : 'opacity-10 bg-current'"
    />
    <div
      class="flex flex-col transition-opacity"
      :class="[
        variant === 'dialog' ? 'gap-3' : 'gap-2.5 px-3 py-1',
        { 'opacity-50': currentMic === 'none' },
      ]"
    >
      <label class="flex items-center justify-between gap-3 select-none cursor-pointer">
        <span :class="variant === 'dialog' ? 'text-sm' : 'text-sm op75 font-bold'">
          {{ variant === 'dialog' ? 'Echo cancellation' : 'Echo Cancellation' }}
        </span>
        <FormCheckbox v-model="echoCancellation" class="shrink-0" />
      </label>
      <div class="flex flex-col gap-1.5">
        <div
          class="select-none"
          :class="variant === 'dialog' ? 'text-xs uppercase opacity-50 tracking-widest' : 'text-sm op75 font-bold'"
        >
          Noise Suppression
        </div>
        <SegmentControl
          v-model="noiseSuppression"
          :options="noiseSuppressionOptions"
          class="!m-0 w-fit"
        />
        <div class="text-xs opacity-50 leading-4 min-h-8">
          {{ noiseSuppressionHelp[noiseSuppression] }}
        </div>
      </div>
    </div>
  </div>
</template>

<style lang="postcss">
.devices-selectors {
  .select-list .items {
    @apply max-h-32 overflow-y-auto;
  }
}

.devices-selectors-dialog {
  .select-list .title {
    @apply text-xs uppercase opacity-50 tracking-widest font-normal px-0 py-0 pb-1;
  }

  .select-list .items {
    @apply -mx-2;
  }
}
</style>
