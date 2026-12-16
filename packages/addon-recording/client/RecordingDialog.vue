<script setup lang="ts">
import FormCheckbox from '@slidev/client/internals/FormCheckbox.vue'
import Modal from '@slidev/client/internals/Modal.vue'
import { useVModel } from '@vueuse/core'
import { nextTick } from 'vue'
import DevicesSelectors from './DevicesSelectors.vue'
import { bitRate, frameRate, getFilename, mimeType, recordCamera, recorder, recordingName, resolution, supportedMimeTypes } from './recording'
import VideoFormat from './VideoFormat.vue'

const props = defineProps({
  modelValue: {
    default: false,
  },
})

const emit = defineEmits<{
  (e: any): void
}>()
const value = useVModel(props, 'modelValue', emit)

const { startRecording } = recorder

const frameRateOptions = [15, 24, 30, 60]
const resolutionOptions = [
  { value: '1280x720', label: '720p (1280x720)' },
  { value: '1920x1080', label: '1080p (1920x1080)' },
  { value: '2560x1440', label: '1440p (2560x1440)' },
  { value: '3840x2160', label: '2160p (3840x2160)' },
]

function close() {
  value.value = false
}

async function start() {
  close()
  await nextTick()
  startRecording({
    mimeType: mimeType.value,
    bitsPerSecond: bitRate.value * 1024,
  })
}
</script>

<template>
  <Modal v-model="value" class="recording-dialog flex flex-col gap-4 w-185 max-w-92vw !overflow-hidden">
    <div class="flex items-center gap-2 text-xl shrink-0">
      <div class="i-carbon:video my-auto" />
      <span>Recording</span>
    </div>
    <div class="recording-dialog-body flex-1 min-h-0 overflow-y-auto -mx-1 px-1">
      <div class="recording-dialog-grid grid gap-6">
        <div class="flex flex-col gap-3.5 min-w-0">
          <div class="form-text">
            <label for="recording-title">Recording Name</label>
            <input
              id="recording-title"
              v-model="recordingName"
              class="bg-transparent text-current"
              name="title"
              type="text"
              placeholder="Enter the title..."
            >
            <div class="text-xs opacity-50 leading-4 mt-1.5">
              Used in the output filename to help organize your recording clips.
            </div>
          </div>

          <div class="form-text">
            <label for="recording-resolution">Resolution</label>
            <select
              id="recording-resolution"
              v-model="resolution"
              name="resolution"
            >
              <option v-for="res in resolutionOptions" :key="res.value" :value="res.value" class="bg-main text-main">
                {{ res.label }}
              </option>
            </select>
          </div>

          <div class="grid grid-cols-2 gap-3">
            <div class="form-text min-w-0">
              <label for="recording-framerate">Frame Rate</label>
              <select
                id="recording-framerate"
                v-model="frameRate"
                name="framerate"
              >
                <option v-for="rate in frameRateOptions" :key="rate" :value="rate" class="bg-main text-main">
                  {{ rate }} fps
                </option>
              </select>
            </div>

            <div class="form-text min-w-0">
              <label for="recording-bitrate">Bitrate</label>
              <div class="relative">
                <input
                  id="recording-bitrate"
                  v-model.number="bitRate"
                  type="number"
                  min="1000"
                  step="1000"
                  class="w-full pr-11"
                  name="bitrate"
                >
                <span class="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs opacity-50 pointer-events-none">kbps</span>
              </div>
            </div>
          </div>

          <div v-if="supportedMimeTypes.length" class="form-text">
            <label>Video Format</label>
            <VideoFormat class="!m-0 w-fit max-w-full" />
          </div>

          <label class="flex items-center justify-between gap-3 text-sm select-none cursor-pointer pt-0.5">
            <span>Record camera separately</span>
            <FormCheckbox v-model="recordCamera" class="shrink-0" />
          </label>

          <div class="text-xs opacity-50 flex flex-col gap-0.5 pt-2 border-t border-main">
            <div class="uppercase tracking-widest mb-0.5">
              Enumerated filenames
            </div>
            <div class="font-mono truncate" :title="getFilename('screen', mimeType)">
              {{ getFilename('screen', mimeType) }}
            </div>
            <div v-if="recordCamera" class="font-mono truncate" :title="getFilename('camera', mimeType)">
              {{ getFilename('camera', mimeType) }}
            </div>
          </div>
        </div>

        <div class="recording-dialog-devices min-w-0">
          <DevicesSelectors variant="dialog" />
        </div>
      </div>
    </div>
    <div class="flex pt-2 border-t border-main shrink-0">
      <button class="slidev-form-button" @click="close">
        Cancel
      </button>
      <div class="flex-auto" />
      <button class="slidev-form-button primary" @click="start">
        Start
      </button>
    </div>
  </Modal>
</template>

<style lang="postcss">
.recording-dialog {
  padding: clamp(1rem, 3vw, 1.25rem) clamp(1rem, 3.5vw, 1.5rem);

  .recording-dialog-body {
    container-type: inline-size;
  }

  .recording-dialog-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  @container (min-width: 36rem) {
    .recording-dialog-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    .recording-dialog-devices {
      @apply border-l border-main pl-6;
    }
  }

  .form-text {
    @apply flex flex-col gap-1;

    label {
      @apply text-xs uppercase opacity-50 tracking-widest;
    }
  }

  input[type='text'],
  input[type='number'],
  select {
    @apply h-9 bg-transparent text-current text-sm border border-main rounded px-2.5 py-1.5;
    @apply focus:(outline-none border-primary);
  }
}
</style>
