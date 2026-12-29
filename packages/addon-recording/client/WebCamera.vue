<script setup lang="ts">
import type { CameraConfig } from '@slidev/types'
import type { CameraPlacement, CameraScreenRect } from './camera'
import { configs, slideHeight, slideWidth, useNav } from '@slidev/client'
import { mainSlideElement } from '@slidev/client/internals/SlideContainer.vue'
import { patch, sharedState } from '@slidev/client/state/shared.ts'
import { StorageSerializers, useDraggable, useElementBounding, useLocalStorage } from '@vueuse/core'
import { computed, nextTick, onUnmounted, ref, watch, watchEffect } from 'vue'
import {
  CAMERA_MIN_SIZE,
  CAMERA_RESIZE_HANDLE_RATIO,
  clampCameraToWindow,
  getResizeHandlePosition,
  hasCameraConfig,
  migrateLegacyCamera,
  projectCamera,
  resolveCamera,
  resolveSyncedCameraPlacement,
  sameCameraPlacement,
  unprojectCamera,
} from './camera'
import { recorder } from './recording'
import { currentCamera } from './state'

const CAMERA_MOVE_MS = 450

const { currentSlideNo, currentFrontmatter, isPresenter } = useNav()
const { streamCamera, showAvatar, toggleAvatar } = recorder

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

const screenSize = ref(0)
const motion = ref(false)
let motionTimer: ReturnType<typeof setTimeout> | undefined
let hasPlaced = false
let legacyMigrated = false
let applyToken = 0

function beginMotion() {
  motion.value = true
  clearTimeout(motionTimer)
  motionTimer = setTimeout(() => {
    motion.value = false
  }, CAMERA_MOVE_MS)
}

function endMotion() {
  motion.value = false
  clearTimeout(motionTimer)
}

onUnmounted(endMotion)

const frame = ref<HTMLDivElement | undefined>()
const handler = ref<HTMLDivElement | undefined>()
const video = ref<HTMLVideoElement | undefined>()

const { x: dragX, y: dragY, style: containerStyle, isDragging } = useDraggable(frame, {
  initialValue: { x: 0, y: 0 },
  onMove({ x, y }) {
    rememberScreen(x, y, screenSize.value)
  },
})
const { isDragging: handlerDown } = useDraggable(handler, {
  onMove({ x, y }) {
    const nextScreenSize = Math.max(1, Math.min(x - dragX.value, y - dragY.value) / CAMERA_RESIZE_HANDLE_RATIO)
    rememberScreen(dragX.value, dragY.value, nextScreenSize)
  },
})

const isCameraActive = computed(() => Boolean(streamCamera.value && showAvatar.value && currentCamera.value !== 'none'))
let syncingToggle = false

function publishCameraState(placement: CameraPlacement = canvasPlacement.value) {
  if (isPresenter.value)
    return
  patch('camera', {
    active: isCameraActive.value,
    placement: { x: placement.x, y: placement.y, size: placement.size },
    slideNo: currentSlideNo.value,
  })
}

function persist(placement: CameraPlacement) {
  if (isConfigured.value) {
    sessionPlacements.set(currentSlideNo.value, placement)
    return
  }
  storedPosition.value = { x: placement.x, y: placement.y }
  storedSize.value = placement.size
}

function migrateLegacyStorage() {
  if (legacyMigrated || !hasSlideBox.value)
    return
  legacyMigrated = true
  if (storedPosition.value != null && storedSize.value != null)
    return
  try {
    const migrated = migrateLegacyCamera(
      storedPosition.value == null
        ? window.localStorage.getItem('slidev-webcam-pos')
        : null,
      storedSize.value == null
        ? window.localStorage.getItem('slidev-webcam-size')
        : null,
      slideRect.value,
      canvas.value,
    )
    if (!migrated)
      return
    if (migrated.x != null && migrated.y != null)
      storedPosition.value = { x: migrated.x, y: migrated.y }
    if (migrated.size != null)
      storedSize.value = migrated.size
  }
  catch {}
}

function syncScreen() {
  if (!hasSlideBox.value)
    return
  const projected = projectCamera(canvasPlacement.value, slideRect.value, canvas.value)
  const screen = clampCameraToWindow(projected, { width: window.innerWidth, height: window.innerHeight })
  screenSize.value = screen.size
  dragX.value = screen.x
  dragY.value = screen.y
}

function rememberScreen(screenX: number, screenY: number, screenDiameter: number) {
  endMotion()
  if (!hasSlideBox.value)
    return
  const screen = clampCameraToWindow(
    { x: screenX, y: screenY, size: screenDiameter },
    { width: window.innerWidth, height: window.innerHeight },
  )
  const next = unprojectCamera(screen, slideRect.value, canvas.value)
  next.size = Math.max(CAMERA_MIN_SIZE, next.size)
  canvasPlacement.value = next
  persist(next)
  syncScreen()
  publishCameraState(next)
}

async function applyForSlide() {
  const token = ++applyToken
  migrateLegacyStorage()
  const next = resolveCamera({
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
  const moved = next.x !== canvasPlacement.value.x
    || next.y !== canvasPlacement.value.y
    || next.size !== canvasPlacement.value.size
  // Enable transition while still at the previous coordinates so the move animates.
  if (moved && hasPlaced) {
    beginMotion()
    await nextTick()
    if (token !== applyToken || isDragging.value || handlerDown.value)
      return
  }
  canvasPlacement.value = next
  if (hasSlideBox.value) {
    syncScreen()
    hasPlaced = true
  }
  if (!sameCameraPlacement(sharedState.camera?.placement, next) || sharedState.camera?.slideNo !== currentSlideNo.value)
    publishCameraState(next)
}

watch(isCameraActive, () => {
  publishCameraState()
})

watch(
  () => sharedState.camera,
  async (remote) => {
    if (isPresenter.value || !remote)
      return

    if (!isDragging.value && !handlerDown.value) {
      const synced = resolveSyncedCameraPlacement(remote, canvasPlacement.value, currentSlideNo.value)
      if (synced) {
        endMotion()
        canvasPlacement.value = synced
        persist(synced)
        if (hasSlideBox.value)
          syncScreen()
      }
    }

    if (!syncingToggle && remote.active !== isCameraActive.value) {
      syncingToggle = true
      try {
        if (remote.active && !showAvatar.value)
          await toggleAvatar()
        else if (!remote.active && showAvatar.value)
          await toggleAvatar()
      }
      catch {
        publishCameraState()
      }
      finally {
        syncingToggle = false
        if (remote.active !== isCameraActive.value)
          publishCameraState()
      }
    }
  },
  { deep: true },
)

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
    void applyForSlide()
  },
  { immediate: true, deep: true },
)

watch(slideRect, () => {
  if (isDragging.value || handlerDown.value || !hasSlideBox.value)
    return
  if (!hasPlaced)
    void applyForSlide()
  else
    syncScreen()
})

watchEffect(() => {
  if (video.value)
    video.value.srcObject = streamCamera.value!
}, { flush: 'post' })

const posTransition = computed(() =>
  motion.value
    ? `left ${CAMERA_MOVE_MS}ms ease, top ${CAMERA_MOVE_MS}ms ease`
    : 'none',
)

const frameStyle = computed(() => ({
  width: `${screenSize.value}px`,
  height: `${screenSize.value}px`,
  transition: motion.value
    ? `width ${CAMERA_MOVE_MS}ms ease, height ${CAMERA_MOVE_MS}ms ease`
    : 'none',
}))

const handleStyle = computed(() => {
  const pos = getResizeHandlePosition(screenSize.value)
  return {
    width: '14px',
    height: '14px',
    top: `${pos.top}px`,
    left: `${pos.left}px`,
    cursor: 'nwse-resize',
    transition: posTransition.value,
  }
})
</script>

<template>
  <div
    v-if="!isPresenter && isCameraActive && hasSlideBox"
    class="fixed z-camera"
    :style="[containerStyle, { transition: posTransition }]"
  >
    <div
      ref="frame"
      class="rounded-full shadow bg-gray-400 bg-opacity-10 overflow-hidden object-cover"
      :style="frameStyle"
    >
      <video
        ref="video"
        autoplay
        muted
        volume="0"
        class="object-cover min-w-full min-h-full rounded-full"
        style="transform: rotateY(180deg);"
      />
    </div>

    <div
      ref="handler"
      class="absolute bottom-0 right-0 rounded-full bg-main shadow opacity-0 shadow z-dragging hover:opacity-100 dark:border dark:border-true-gray-700"
      :style="handleStyle"
      :class="handlerDown ? '!opacity-100' : ''"
    />
  </div>
</template>
