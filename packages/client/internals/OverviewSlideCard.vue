<script setup lang="ts">
import type { ClicksContext, SlideRoute } from '@slidev/types'
import { computed, ref } from 'vue'
import ClicksSlider from './ClicksSlider.vue'
import SlideContainer from './SlideContainer.vue'
import SlideWrapper from './SlideWrapper.vue'

const props = defineProps<{
  route: SlideRoute
  index: number
  width: number
  clicksContext: ClicksContext
  active: boolean
  isPreviewMode: boolean
  isEmbeddedPreviewMode: boolean
}>()

const emit = defineEmits<{
  (type: 'activate'): void
  (type: 'reset'): void
  (type: 'toggle'): void
  (type: 'open'): void
  (type: 'openSource', e: MouseEvent): void
}>()

// Only known once the slide is mounted. Read it here and not in the overview page,
// otherwise every slide that finishes loading re-renders all the others.
const hasClicks = computed(() => !!(props.route.meta?.clicks || props.clicksContext.total))

const preview = ref<HTMLElement>()
defineExpose({ preview })
</script>

<template>
  <div
    class="overview-slide-card flex flex-col shrink-0 max-w-full"
    :class="isEmbeddedPreviewMode ? 'my1 gap-0' : 'my5 gap-2'"
    :style="{ width: `${width}px` }"
  >
    <div
      v-if="isEmbeddedPreviewMode"
      class="flex items-end gap-2"
    >
      <button
        type="button"
        class="select-none pl-1 text-lg leading-tight op60 tabular-nums hover:op90 hover:underline underline-offset-2"
        @click="emit('openSource', $event)"
      >
        {{ index + 1 }}
      </button>
      <ClicksSlider
        v-if="hasClicks"
        :active="active"
        :clicks-context="clicksContext"
        resettable
        compact
        attached
        class="print:hidden ml-auto w-88 min-w-[70%] max-w-[calc(100%-3rem)]"
        @dblclick="emit('toggle')"
        @activate="emit('activate')"
        @reset="emit('reset')"
      />
    </div>
    <div
      ref="preview"
      class="border rounded border-main overflow-hidden bg-main h-max"
      :class="[isEmbeddedPreviewMode && hasClicks ? 'rounded-tr-0' : '', isEmbeddedPreviewMode ? '' : 'select-none']"
      @dblclick="!isEmbeddedPreviewMode && emit('open')"
    >
      <SlideContainer
        :key="route.no"
        :width="width"
        :class="isEmbeddedPreviewMode ? '' : 'pointer-events-none important:[&_*]:select-none'"
      >
        <SlideWrapper
          :clicks-context="clicksContext"
          :route="route"
          render-context="overview"
        />
      </SlideContainer>
    </div>
    <ClicksSlider
      v-if="hasClicks && !isEmbeddedPreviewMode"
      :active="active"
      :clicks-context="clicksContext"
      resettable
      class="print:hidden ml-1 w-[calc(100%-0.25rem)]"
      :class="isPreviewMode ? '' : 'mt-2'"
      @dblclick="emit('toggle')"
      @activate="emit('activate')"
      @reset="emit('reset')"
    />
  </div>
</template>
