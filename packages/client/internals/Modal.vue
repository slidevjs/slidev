<script setup lang="ts">
import { useVModel } from '@vueuse/core'

const props = defineProps({
  modelValue: {
    default: false,
  },
  class: {
    default: '',
  },
})

const emit = defineEmits(['update:modelValue'])
const value = useVModel(props, 'modelValue', emit)

function onClick() {
  value.value = false
}
</script>

<template>
  <KeepAlive>
    <div v-if="value" class="slidev-modal-backdrop fixed inset-0 grid p-3 sm:p-4 z-modal">
      <div
        bg="black opacity-80"
        class="fixed inset-0 -z-1"
        @click="onClick()"
      />
      <div
        class="slidev-modal-panel m-auto rounded-md bg-main shadow max-w-[calc(100vw-1.5rem)] overflow-y-auto"
        dark:border="~ main"
        :class="props.class"
      >
        <slot />
      </div>
    </div>
  </KeepAlive>
</template>

<style scoped>
.slidev-modal-backdrop {
  padding-top: max(0.75rem, env(safe-area-inset-top));
  padding-bottom: max(0.75rem, env(safe-area-inset-bottom));
}

.slidev-modal-panel {
  max-height: calc(100vh - 1.5rem);
  max-height: calc(100dvh - 1.5rem - env(safe-area-inset-top) - env(safe-area-inset-bottom));
}
</style>
