<script setup lang="ts">
import type { CameraConfig } from '@slidev/types'
import type { PresenterCameraPreviewMode } from './state'
import { configs, slideHeight, slideWidth, useNav } from '@slidev/client'
import IconButton from '@slidev/client/internals/IconButton.vue'
import MenuButton from '@slidev/client/internals/MenuButton.vue'
import { patch, sharedState } from '@slidev/client/state/shared.ts'
import { StorageSerializers, useLocalStorage } from '@vueuse/core'
import { computed } from 'vue'
import { resolveCamera } from './camera'
import { recorder } from './recording'
import { currentCamera, presenterCameraPreviewMode } from './state'

const { currentSlideNo, currentFrontmatter } = useNav()
const { showAvatar, streamCamera, toggleAvatar } = recorder

const storedSize = useLocalStorage<number | null>('slidev-webcam-slide-size', null, {
  writeDefaults: false,
  serializer: StorageSerializers.number,
})
const storedPosition = useLocalStorage<{ x: number, y: number } | null>('slidev-webcam-slide-pos', null, {
  writeDefaults: false,
  deep: true,
  serializer: StorageSerializers.object,
})

const isCameraActive = computed(() => Boolean(sharedState.camera?.active || (showAvatar.value && streamCamera.value)))

const modes: { value: PresenterCameraPreviewMode, label: string, icon: string }[] = [
  { value: 'silhouette', label: 'Silhouette', icon: 'i-carbon:circle-solid' },
  { value: 'outline', label: 'Outline', icon: 'i-carbon:circle-dash' },
  { value: 'live', label: 'Live video', icon: 'i-carbon:video' },
  { value: 'hidden', label: 'Hidden', icon: 'i-carbon:view-off' },
]

async function onToggleCamera() {
  const nextActive = !isCameraActive.value
  patch('camera', {
    active: nextActive,
    placement: sharedState.camera?.placement,
    slideNo: currentSlideNo.value,
  })
  // If presenter tab itself owns the camera stream, toggle it locally too.
  if (showAvatar.value && !nextActive)
    await toggleAvatar()
}

function resetCameraPosition() {
  storedPosition.value = null
  storedSize.value = null
  const next = resolveCamera({
    slide: currentFrontmatter.value?.camera as CameraConfig | undefined,
    global: configs.camera,
    canvas: {
      width: slideWidth.value,
      height: slideHeight.value,
    },
  })
  patch('camera', {
    active: isCameraActive.value,
    placement: next,
    slideNo: currentSlideNo.value,
  })
}
</script>

<template>
  <template v-if="currentCamera !== 'none'">
    <IconButton
      :class="{ 'text-green-500': isCameraActive }"
      title="Toggle camera overlay"
      @click="onToggleCamera"
    >
      <div class="i-carbon:user-avatar" />
    </IconButton>

    <MenuButton>
      <template #button>
        <IconButton title="Camera preview options" class="h-full !text-sm !px-0 aspect-initial">
          <div class="i-carbon:chevron-up opacity-50" />
        </IconButton>
      </template>
      <template #menu>
        <div class="w-52 flex flex-col gap-1 p-1 text-sm">
          <div class="px-2 py-1 text-xs font-bold op50 select-none">
            Presenter camera preview
          </div>
          <button
            v-for="mode in modes"
            :key="mode.value"
            class="flex items-center gap-2 px-2 py-1.5 rounded text-left hover:bg-active"
            :class="presenterCameraPreviewMode === mode.value ? 'text-primary font-medium' : ''"
            @click="presenterCameraPreviewMode = mode.value"
          >
            <div :class="mode.icon" />
            <span>{{ mode.label }}</span>
            <div v-if="presenterCameraPreviewMode === mode.value" class="i-carbon:checkmark ml-auto" />
          </button>
          <div class="h-1px opacity-10 bg-current w-full my-1" />
          <button
            class="flex items-center gap-2 px-2 py-1.5 rounded text-left hover:bg-active"
            @click="resetCameraPosition"
          >
            <div class="i-carbon:reset" />
            <span>Reset camera position</span>
          </button>
        </div>
      </template>
    </MenuButton>
  </template>
</template>
