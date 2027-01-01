<script setup lang="ts">
import { onBeforeUnmount, shallowRef, useTemplateRef } from 'vue'

const video = useTemplateRef('video')
const stream = shallowRef<MediaStream | null>(null)

function stopCapture() {
  if (!stream.value)
    return

  stream.value.removeEventListener('inactive', stopCapture)
  stream.value.removeEventListener('ended', stopCapture)
  stream.value.getTracks().forEach(track => track.stop())
  stream.value = null
  if (video.value)
    video.value.srcObject = null
}

onBeforeUnmount(stopCapture)

async function startCapture() {
  const capture = await navigator.mediaDevices.getDisplayMedia({
    video: {
      // @ts-expect-error missing types
      cursor: 'always',
    },
    audio: false,
    selfBrowserSurface: 'include',
    preferCurrentTab: false,
  })

  if (!video.value || stream.value) {
    capture.getTracks().forEach(track => track.stop())
    return
  }

  stream.value = capture
  video.value.srcObject = capture
  capture.addEventListener('inactive', stopCapture)
  capture.addEventListener('ended', stopCapture)
}
</script>

<template>
  <div h-full w-full>
    <video v-show="stream" ref="video" autoplay muted class="w-full h-full object-contain" />
    <div v-if="!stream" w-full h-full flex="~ col gap-4 items-center justify-center">
      <div op50>
        Use screen capturing to mirror your main screen back to presenter view.<br>
        Click the button below and <b>select your other monitor or window</b>.
      </div>
      <button class="slidev-form-button" @click="startCapture">
        Start Screen Mirroring
      </button>
    </div>
  </div>
</template>
