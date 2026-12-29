<script setup lang="ts">
import { useElementBounding, useStyleTag } from '@vueuse/core'
import { computed, nextTick, ref, shallowRef, watch } from 'vue'
import { useHideCursorIdle } from '../composables/useHideCursorIdle'
import { useNav } from '../composables/useNav'
import { useSwipeControls } from '../composables/useSwipeControls'
import { useWakeLock } from '../composables/useWakeLock'
import Controls from '../internals/Controls.vue'
import LaserPointer from '../internals/LaserPointer.vue'
import NavControls from '../internals/NavControls.vue'
import PresenterMouse from '../internals/PresenterMouse.vue'
import SlideContainer from '../internals/SlideContainer.vue'
import SlidesShow from '../internals/SlidesShow.vue'
import { onContextMenu } from '../logic/contextMenu'
import { registerShortcuts } from '../logic/shortcuts'
import { editorHeight, editorWidth, isEditorVertical, isScreenVertical, showEditor, viewerCssFilter, viewerCssFilterDefaults } from '../state'
import { isDrawing } from '../state/drawings'

const NAV_CORNER_TRIGGER_SIZE = 48
const INTERACTIVE_SELECTOR = 'a,button,input,select,textarea,label,summary,video,audio,[role="button"],[role="link"],[contenteditable]:not([contenteditable="false"]),[tabindex]:not([tabindex="-1"])'
const POPPER_SELECTOR = '.v-popper__popper'
const OPEN_POPOVER_SELECTOR = '.z-menu,.v-popper--shown'

const { next, prev, isPrintMode, isPlaying, isEmbedded } = useNav()

const root = ref<HTMLDivElement>()
const navControlsRef = ref<HTMLDivElement>()
const showNavControls = ref(false)
const navBounds = useElementBounding(navControlsRef)

function isNavOrPopper(target: EventTarget | null) {
  return navControlsRef.value?.contains(target as Node | null)
    || (target instanceof Element && target.closest(POPPER_SELECTOR) !== null)
}

function onClick(e: MouseEvent) {
  if (showNavControls.value && !isNavOrPopper(e.target))
    showNavControls.value = false

  if (showEditor.value)
    return

  if (e.button === 0 && (e.target as HTMLElement)?.id === 'slide-container') {
    // click right to next, left to previous
    if ((e.pageX / window.innerWidth) > 0.5)
      next()
    else
      prev()
  }
}

const { direction: swipeDirection } = useSwipeControls(root)

// A finger press can start a swipe, so touch waits for the release.
function onPointerUp(e: PointerEvent) {
  if (e.pointerType === 'touch' && swipeDirection.value === 'none')
    onClick(e)
}

registerShortcuts()
if (__SLIDEV_FEATURE_WAKE_LOCK__)
  useWakeLock()
useHideCursorIdle(computed(() => isPlaying.value && !isEmbedded.value && !showEditor.value))

if (import.meta.hot) {
  useStyleTag(computed(() => showEditor.value
    ? `
    vite-error-overlay {
      --width: calc(100vw - ${isEditorVertical.value ? 0 : editorWidth.value}px);
      --height: calc(100vh - ${isEditorVertical.value ? editorHeight.value : 0}px);
      position: fixed;
      left: 0;
      top: 0;
      width: calc(var(--width) / var(--slidev-slide-scale));
      height: calc(var(--height) / var(--slidev-slide-scale));
      transform-origin: top left;
      transform: scale(var(--slidev-slide-scale));
    }`
    : '',
  ))
}

const persistNav = computed(() => isScreenVertical.value || showEditor.value)

watch([persistNav, isDrawing], ([persist, drawing]) => {
  if (persist || drawing)
    showNavControls.value = false
  else
    nextTick(navBounds.update)
})

function onPointerMove(e: PointerEvent) {
  if (persistNav.value || isDrawing.value)
    return

  if (navControlsRef.value?.contains(e.target as Node | null)) {
    showNavControls.value = true
    return
  }

  if (!navBounds.width.value || !navBounds.height.value)
    return

  if (showNavControls.value) {
    const inNavRect = e.clientX >= navBounds.left.value
      && e.clientX <= navBounds.right.value
      && e.clientY >= navBounds.top.value
      && e.clientY <= navBounds.bottom.value
    if (!inNavRect && !isNavOrPopper(e.target) && !navControlsRef.value?.querySelector(OPEN_POPOVER_SELECTOR))
      showNavControls.value = false
    return
  }

  const dx = e.clientX - navBounds.left.value
  const dy = navBounds.bottom.value - e.clientY
  if (
    dx >= 0 && dx <= NAV_CORNER_TRIGGER_SIZE
    && dy >= 0 && dy <= NAV_CORNER_TRIGGER_SIZE
    && !(e.target instanceof Element && e.target.closest(INTERACTIVE_SELECTOR))
  ) {
    showNavControls.value = true
  }
}

function onPointerLeave(e: PointerEvent) {
  if (!showNavControls.value)
    return

  if (!isNavOrPopper(e.relatedTarget) && !navControlsRef.value?.querySelector(OPEN_POPOVER_SELECTOR))
    showNavControls.value = false
}

const SideEditor = shallowRef<any>()
if (__DEV__ && __SLIDEV_FEATURE_EDITOR__)
  import('../internals/SideEditor.vue').then(v => SideEditor.value = v.default)

const contentStyle = computed(() => {
  let filter = ''

  if (viewerCssFilter.value.brightness !== viewerCssFilterDefaults.brightness)
    filter += `brightness(${viewerCssFilter.value.brightness}) `
  if (viewerCssFilter.value.contrast !== viewerCssFilterDefaults.contrast)
    filter += `contrast(${viewerCssFilter.value.contrast}) `
  if (viewerCssFilter.value.sepia !== viewerCssFilterDefaults.sepia)
    filter += `sepia(${viewerCssFilter.value.sepia}) `
  if (viewerCssFilter.value.hueRotate !== viewerCssFilterDefaults.hueRotate)
    filter += `hue-rotate(${viewerCssFilter.value.hueRotate}deg) `
  if (viewerCssFilter.value.invert)
    filter += 'invert(1) '

  return {
    filter,
  }
})
</script>

<template>
  <div
    id="page-root" ref="root" class="grid"
    :class="isEditorVertical ? 'grid-rows-[1fr_max-content]' : 'grid-cols-[1fr_max-content]'"
  >
    <SlideContainer
      :style="{ background: 'var(--slidev-slide-container-background, black)' }"
      is-main
      :content-style="contentStyle"
      @pointerdown="$event.pointerType !== 'touch' && onClick($event)"
      @pointerup="onPointerUp"
      @pointermove="onPointerMove"
      @pointerleave="onPointerLeave"
      @contextmenu="onContextMenu"
    >
      <template #default>
        <SlidesShow render-context="slide" />
        <PresenterMouse />
        <LaserPointer />
      </template>
      <template #controls>
        <div
          v-if="!isPrintMode"
          ref="navControlsRef"
          class="absolute bottom-0 left-0 transition duration-300"
          :class="[
            persistNav
              ? '!opacity-100 right-0'
              : [
                'p-2 focus-within:opacity-100 focus-visible:opacity-100',
                showNavControls
                  ? 'opacity-100 pointer-events-auto'
                  : 'opacity-0 pointer-events-none focus-within:pointer-events-auto focus-visible:pointer-events-auto',
              ],
            isDrawing ? '!pointer-events-none' : '',
          ]"
          @pointerleave="onPointerLeave"
        >
          <NavControls :persist="persistNav" />
        </div>
      </template>
    </SlideContainer>
    <SideEditor v-if="SideEditor && showEditor" :resize="true" />
  </div>
  <Controls v-if="!isPrintMode" />
</template>
