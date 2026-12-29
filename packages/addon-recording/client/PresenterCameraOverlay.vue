<script setup lang="ts">
import type { CameraConfig } from '@slidev/types'
import type { CameraPlacement, CameraScreenRect } from './camera'
import { configs, slideHeight, slideWidth, useNav } from '@slidev/client'
import { mainSlideElement } from '@slidev/client/internals/SlideContainer.vue'
import { patch, sharedState } from '@slidev/client/state/shared.ts'
import { StorageSerializers, useDraggable, useElementBounding, useLocalStorage } from '@vueuse/core'
import { computed, ref, watch, watchEffect } from 'vue'
import {
  CAMERA_MIN_SIZE,
  CAMERA_RESIZE_HANDLE_RATIO,
  clampCameraToCanvas,
  getResizeHandlePosition,
  hasCameraConfig,
  projectCamera,
  resolveCamera,
  resolveSyncedCameraPlacement,
  unprojectCamera,
} from './camera'
import { recorder } from './recording'
import { presenterCameraPreviewMode } from './state'

const { currentSlideNo, currentFrontmatter, isPresenter } = useNav()
const { streamCamera, showAvatar } = recorder

const canvas = computed(() => ({
  width: slideWidth.value,
  height: slideHeight.value,
}))
const slideCamera = computed(() => currentFrontmatter.value?.camera as CameraConfig | undefined)
const isConfigured = computed(() => hasCameraConfig(slideCamera.value) || hasCameraConfig(configs.camera))

const storedSize = useLocalStorage<number | null>('slidev-webcam-slide-size', null, {
  writeDefaults: false,
  serializer: StorageSerializers.number,
})
const storedPosition = useLocalStorage<{ x: number, y: number } | null>('slidev-webcam-slide-pos', null, {
  writeDefaults: false,
  deep: true,
  serializer: StorageSerializers.object,
})

const canvasPlacement = ref<CameraPlacement>({ x: 0, y: 0, size: 0 })
const sessionPlacements = new Map<number, CameraPlacement>()

const slideBounds = useElementBounding(mainSlideElement)
const slideRect = computed<CameraScreenRect>(() => ({
  left: slideBounds.left.value,
  top: slideBounds.top.value,
  width: slideBounds.width.value,
  height: slideBounds.height.value,
}))
const hasSlideBox = computed(() => slideRect.value.width > 0 && slideRect.value.height > 0)

const isCameraActive = computed(() => Boolean(sharedState.camera?.active || (showAvatar.value && streamCamera.value)))
const isVisible = computed(() =>
  isPresenter.value
  && hasSlideBox.value
  && isCameraActive.value
  && presenterCameraPreviewMode.value !== 'hidden',
)
const hasLocalLiveStream = computed(() => presenterCameraPreviewMode.value === 'live' && Boolean(streamCamera.value))

const screenPlacement = computed(() =>
  projectCamera(canvasPlacement.value, slideRect.value, canvas.value),
)

const frame = ref<HTMLDivElement | undefined>()
const handler = ref<HTMLDivElement | undefined>()
const video = ref<HTMLVideoElement | undefined>()

function persistAndSync(next: CameraPlacement) {
  const clamped = clampCameraToCanvas(next, canvas.value)
  canvasPlacement.value = clamped
  if (isConfigured.value) {
    sessionPlacements.set(currentSlideNo.value, clamped)
  }
  else {
    storedPosition.value = { x: clamped.x, y: clamped.y }
    storedSize.value = clamped.size
  }
  patch('camera', {
    active: isCameraActive.value,
    placement: { x: clamped.x, y: clamped.y, size: clamped.size },
    slideNo: currentSlideNo.value,
  })
}

const { isDragging } = useDraggable(frame, {
  preventDefault: true,
  stopPropagation: true,
  onMove({ x, y }) {
    if (!hasSlideBox.value)
      return
    const next = unprojectCamera(
      { x, y, size: screenPlacement.value.size },
      slideRect.value,
      canvas.value,
    )
    persistAndSync(next)
  },
})

const { isDragging: handlerDown } = useDraggable(handler, {
  preventDefault: true,
  stopPropagation: true,
  onMove({ x, y }) {
    if (!hasSlideBox.value)
      return
    const currentScreen = screenPlacement.value
    const nextScreenSize = Math.max(
      CAMERA_MIN_SIZE * (slideRect.value.width / Math.max(canvas.value.width, 1)),
      Math.min(x - currentScreen.x, y - currentScreen.y) / CAMERA_RESIZE_HANDLE_RATIO,
    )
    const next = unprojectCamera(
      { x: currentScreen.x, y: currentScreen.y, size: nextScreenSize },
      slideRect.value,
      canvas.value,
    )
    persistAndSync(next)
  },
})

function applyForSlide() {
  const remote = resolveSyncedCameraPlacement(sharedState.camera, canvasPlacement.value, currentSlideNo.value)
  if (remote) {
    canvasPlacement.value = remote
    return
  }
  canvasPlacement.value = resolveCamera({
    slide: slideCamera.value,
    global: configs.camera,
    session: isConfigured.value
      ? sessionPlacements.get(currentSlideNo.value)
      : null,
    stored: {
      x: storedPosition.value?.x,
      y: storedPosition.value?.y,
      size: storedSize.value ?? undefined,
    },
    canvas: canvas.value,
  })
}

watch(
  [
    currentSlideNo,
    slideCamera,
    () => configs.camera,
    canvas,
  ],
  () => {
    if (isDragging.value || handlerDown.value)
      return
    applyForSlide()
  },
  { immediate: true, deep: true },
)

watch(
  () => sharedState.camera,
  (remote) => {
    if (isDragging.value || handlerDown.value)
      return
    const synced = resolveSyncedCameraPlacement(remote, canvasPlacement.value, currentSlideNo.value)
    if (synced) {
      canvasPlacement.value = synced
      if (isConfigured.value) {
        sessionPlacements.set(currentSlideNo.value, synced)
      }
      else {
        storedPosition.value = { x: synced.x, y: synced.y }
        storedSize.value = synced.size
      }
    }
  },
  { deep: true },
)

watchEffect(() => {
  if (video.value && hasLocalLiveStream.value)
    video.value.srcObject = streamCamera.value!
}, { flush: 'post' })

const containerStyle = computed(() => ({
  left: `${screenPlacement.value.x}px`,
  top: `${screenPlacement.value.y}px`,
  width: `${screenPlacement.value.size}px`,
  height: `${screenPlacement.value.size}px`,
}))

const frameClasses = computed(() => {
  if (presenterCameraPreviewMode.value === 'outline')
    return 'border-2 border-dashed border-primary bg-transparent'
  if (hasLocalLiveStream.value)
    return 'bg-gray-900/20 border-2 border-white/80 shadow overflow-hidden'
  return 'bg-black/65 border-2 border-white/80 shadow text-white/80'
})

const handleStyle = computed(() => {
  const pos = getResizeHandlePosition(screenPlacement.value.size)
  return {
    width: '14px',
    height: '14px',
    top: `${pos.top}px`,
    left: `${pos.left}px`,
    cursor: 'nwse-resize',
  }
})
</script>

<template>
  <div
    v-if="isVisible"
    role="group"
    aria-label="Camera preview overlay"
    class="fixed z-camera select-none"
    :style="containerStyle"
    @pointerdown.stop
    @mousedown.stop
    @click.stop
  >
    <div
      ref="frame"
      title="Drag to reposition camera"
      class="w-full h-full rounded-full cursor-move flex items-center justify-center transition-colors"
      :class="frameClasses"
    >
      <video
        v-if="hasLocalLiveStream"
        ref="video"
        autoplay
        muted
        volume="0"
        class="object-cover min-w-full min-h-full rounded-full pointer-events-none"
        style="transform: rotateY(180deg);"
      />
      <div
        v-else-if="presenterCameraPreviewMode !== 'outline'"
        class="i-carbon:video text-lg pointer-events-none"
        :title="presenterCameraPreviewMode === 'live' ? 'Live stream unavailable in presenter tab' : 'Camera area preview'"
      />
    </div>

    <div
      ref="handler"
      role="button"
      aria-label="Resize camera"
      title="Drag to resize camera"
      class="absolute rounded-full bg-main shadow z-dragging border border-main opacity-75 hover:opacity-100"
      :class="handlerDown ? '!opacity-100' : ''"
      :style="handleStyle"
    />
  </div>
</template>
