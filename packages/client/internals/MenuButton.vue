<script setup lang="ts">
import { onClickOutside, useEventListener, useVModel } from '@vueuse/core'
import { nextTick, ref, shallowRef, watch } from 'vue'

const props = defineProps({
  modelValue: {
    default: false,
  },
  disabled: {
    default: false,
  },
})

const emit = defineEmits<{
  (e: any): void
}>()
const value = useVModel(props, 'modelValue', emit, { passive: true })
const el = ref<HTMLDivElement>()
const menuEl = ref<HTMLDivElement>()
const offsetX = shallowRef(0)

function updateMenuPosition() {
  if (!value.value || !el.value || !menuEl.value) {
    offsetX.value = 0
    return
  }
  const margin = 8
  const elRect = el.value.getBoundingClientRect()
  const menuRect = menuEl.value.getBoundingClientRect()
  const maxLeft = Math.max(margin, window.innerWidth - margin - menuRect.width)
  const clampedLeft = Math.min(Math.max(margin, elRect.left), maxLeft)
  offsetX.value = Math.round(clampedLeft - elRect.left)
}

watch(value, (open) => {
  if (open)
    nextTick(updateMenuPosition)
  else
    offsetX.value = 0
})

useEventListener(window, 'resize', updateMenuPosition)

onClickOutside(el, () => {
  value.value = false
})
</script>

<template>
  <div ref="el" class="flex relative">
    <button :class="{ disabled }" @click="value = !value">
      <slot name="button" :value :class="{ disabled }" />
    </button>
    <KeepAlive>
      <div
        v-if="value"
        ref="menuEl"
        class="bg-main text-main shadow-xl absolute bottom-10 left-0 z-menu py2 max-w-[calc(100vw-1rem)] max-h-[calc(100dvh-5rem)] overflow-y-auto"
        :style="offsetX ? { left: `${offsetX}px` } : undefined"
        border="~ main rounded-md"
      >
        <slot name="menu" />
      </div>
    </KeepAlive>
  </div>
</template>
