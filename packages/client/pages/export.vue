<script setup lang="ts">
import type { ScreenshotSession } from '../logic/screenshot'
import { sleep } from '@antfu/utils'
import { getExportClickSteps, parseRangeString, resolveSlideExport } from '@slidev/parser/utils'
import { useHead } from '@unhead/vue'
import { provideLocal, useDebounceFn, useElementSize, useStyleTag } from '@vueuse/core'
import { computed, ref, useTemplateRef, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useDarkMode } from '../composables/useDarkMode'
import { useNav } from '../composables/useNav'
import { injectionSlideScale } from '../constants'
import { configs, slideHeight, slidesTitle, slideWidth } from '../env'
import ExportPdfTip from '../internals/ExportPdfTip.vue'
import FormCheckbox from '../internals/FormCheckbox.vue'
import FormItem from '../internals/FormItem.vue'
import PrintSlide from '../internals/PrintSlide.vue'
import SegmentControl from '../internals/SegmentControl.vue'
import { isPdfExportSupported } from '../logic/printSupport'
import { isScreenshotSupported, startScreenshotSession } from '../logic/screenshot'
import { captureDelay, skipExportPdfTip } from '../state'
import Play from './play.vue'

const { slides, isPrintWithClicks, hasNext, go, next, currentSlideNo, clicks, clicksContext, printRange } = useNav()
const router = useRouter()
const { isColorSchemaConfigured, isDark } = useDarkMode()
const { width: containerWidth } = useElementSize(useTemplateRef('export-container'))
const { height: contentHeight } = useElementSize(useTemplateRef('export-content'))
const scale = computed(() => containerWidth.value / slideWidth.value)
const contentMarginBottom = computed(() => `${contentHeight.value * (scale.value - 1)}px`)
const rangesRaw = ref('')
const initialWait = ref(1000)
type ScreenshotResult = { slideIndex: number, clickIndex: number, dataUrl: string }[]
const screenshotSession = ref<ScreenshotSession | null>(null)
const capturedImages = ref<ScreenshotResult | null>(null)
const title = ref(configs.exportFilename || slidesTitle)
const pdfExportSupported = isPdfExportSupported(window.navigator.userAgent)

useHead({
  title,
})

provideLocal(injectionSlideScale, scale)

const showExportPdfTip = ref(false)
function pdf() {
  if (skipExportPdfTip.value) {
    doPrint()
  }
  else {
    showExportPdfTip.value = true
  }
}

function doPrint() {
  setTimeout(window.print, 100)
}

const updatePrintRange = useDebounceFn(() => {
  printRange.value = parseRangeString(slides.value.length, rangesRaw.value)
}, 300)
watch([slides, rangesRaw], updatePrintRange, { flush: 'sync' })

function getSlideExport(no: number) {
  const route = slides.value[no - 1]
  if (!route)
    return null
  const resolved = resolveSlideExport(route.meta.slide?.frontmatter.export, isPrintWithClicks.value)
  if (!resolved.enabled || (Array.isArray(resolved.clicks) && !resolved.clicks.length))
    return null
  return resolved
}

const noSlidesToExport = computed(() =>
  !updatePrintRange.isPending.value && !printRange.value.some(getSlideExport),
)

function shouldCaptureClick() {
  if (!printRange.value.includes(currentSlideNo.value))
    return false
  const resolved = getSlideExport(currentSlideNo.value)
  if (!resolved)
    return false
  if (resolved.clicks === true)
    return true
  const { clicksStart, total } = clicksContext.value
  return getExportClickSteps(resolved.clicks, clicksStart, total).includes(clicks.value)
}

async function capturePngs() {
  if (screenshotSession.value) {
    screenshotSession.value.dispose()
    screenshotSession.value = null
  }
  updatePrintRange.flush()
  if (noSlidesToExport.value)
    return []
  if (capturedImages.value)
    return capturedImages.value
  try {
    const scale = 2
    screenshotSession.value = await startScreenshotSession(slideWidth.value * scale, slideHeight.value * scale)
    const result: ScreenshotResult = []

    go(1, 0, true)

    await sleep(initialWait.value + captureDelay.value)
    while (true) {
      if (!screenshotSession.value) {
        break
      }
      if (shouldCaptureClick()) {
        result.push({
          slideIndex: currentSlideNo.value - 1,
          clickIndex: clicks.value,
          dataUrl: screenshotSession.value.screenshot(document.getElementById('slide-content')!),
        })
      }
      if (hasNext.value) {
        await sleep(captureDelay.value)
        next()
        await sleep(captureDelay.value)
      }
      else {
        break
      }
    }

    if (screenshotSession.value) {
      screenshotSession.value.dispose()
      capturedImages.value = result
      screenshotSession.value = null
    }
  }
  catch (e) {
    console.error(e)
    capturedImages.value = null
  }
  finally {
    router.push('/export')
  }
  return capturedImages.value
}

const pptxMissing = ref(false)

async function pptx() {
  pptxMissing.value = false
  let PptxGen: (typeof import('pptxgenjs'))['default'] | null = null
  try {
    PptxGen = (await import('pptxgenjs')).default
  }
  catch {
    PptxGen = null
  }
  if (!PptxGen) {
    pptxMissing.value = true
    return
  }

  const pngs = await capturePngs()
  if (!pngs?.length)
    return
  const pptx = new PptxGen()

  const layoutName = `${slideWidth.value}x${slideHeight.value}`
  pptx.defineLayout({
    name: layoutName,
    width: slideWidth.value / 96,
    height: slideHeight.value / 96,
  })
  pptx.layout = layoutName
  if (configs.author)
    pptx.author = configs.author
  pptx.company = 'Created using Slidev'
  pptx.title = title.value
  if (typeof configs.info === 'string')
    pptx.subject = configs.info

  pngs.forEach(({ slideIndex, dataUrl }) => {
    const slide = pptx.addSlide()
    slide.background = {
      data: dataUrl,
    }

    const note = slides.value[slideIndex].meta.slide.note
    if (note)
      slide.addNotes(note)
  })

  const blob = await pptx.write({
    outputType: 'blob',
    compression: true,
  }) as Blob
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `${title.value}.pptx`
  a.click()
}

async function pngsGz() {
  const pngs = await capturePngs()
  if (!pngs?.length)
    return
  const { createTarGzip } = await import('nanotar')
  const data = await createTarGzip(
    pngs.map(({ slideIndex, dataUrl }) => ({
      name: `${slideIndex}.png`,
      data: new Uint8Array(atob(dataUrl.split(',')[1]).split('').map(char => char.charCodeAt(0))),
    })),
  )
  const a = document.createElement('a')
  const blob = new Blob([data as any], { type: 'application/gzip' })
  a.href = URL.createObjectURL(blob)
  a.download = `${title.value}.tar.gz`
  a.click()
}

useStyleTag(computed(() => screenshotSession.value?.isActive
  ? `
html {
  cursor: none;
  margin-bottom: 20px;
}
body {
  pointer-events: none;
}`
  : `
:root {
  --slidev-slide-scale: ${scale.value};
}
`))

// clear captured images when settings changed
watch(
  [
    isDark,
    printRange,
    isPrintWithClicks,
  ],
  () => capturedImages.value = null,
  { flush: 'sync' },
)

// clear captured images when HMR
if (import.meta.hot) {
  import.meta.hot.on('vite:beforeUpdate', () => {
    capturedImages.value = null
  })
}
</script>

<template>
  <Play v-if="screenshotSession?.isActive" />
  <div
    v-else
    class="fixed inset-0 flex flex-col md:flex-row md:gap-8 print:position-unset print:inset-0 print:block print:min-h-max md:justify-center overflow-y-auto md:overflow-hidden bg-main"
  >
    <div class="print:hidden w-full md:w-100 md:shrink-0 min-w-0 flex flex-col gap-3 p-4 sm:p-6 md:of-y-auto">
      <h1 class="export-heading md:my-4 flex flex-wrap items-center gap-2 w-full">
        <RouterLink to="/" class="i-carbon:previous-outline op-70 hover:op-100 shrink-0" />
        <span>Browser Exporter</span>
        <sup op50 italic text-sm>Experimental</sup>
      </h1>
      <div flex="~ col gap-2" class="min-w-0">
        <h2>Options</h2>
        <FormItem title="Title">
          <input v-model="title" type="text">
        </FormItem>
        <FormItem title="Range">
          <input v-model="rangesRaw" type="text" :placeholder="`1-${slides.length}`">
        </FormItem>
        <FormItem title="Color Mode">
          <SegmentControl
            v-model="isDark"
            :options="[
              { value: false, label: 'Light' },
              { value: true, label: 'Dark' },
            ]"
            :disabled="isColorSchemaConfigured"
          />
        </FormItem>
        <FormItem title="With clicks">
          <FormCheckbox v-model="isPrintWithClicks" />
        </FormItem>
      </div>
      <div class="hidden md:block flex-grow" />
      <div class="min-w-0" flex="~ col gap-3">
        <div border="~ main rounded-lg" p3 flex="~ col gap-2" :class="pdfExportSupported ? '' : 'border-orange'">
          <h2>Export as Vector File</h2>
          <div v-if="!pdfExportSupported" class="text-orange/100 p-1 mb-2 bg-orange/10 rounded text-sm">
            <span class="i-carbon:warning-alt inline-block mb--.5" />
            Your browser may not export the PDF as intended.
            If you encounter issues, please use a modern Chromium-based browser,
            or export via the CLI.
          </div>
          <div class="flex flex-col gap-2">
            <button class="slidev-form-button" @click="pdf">
              PDF
            </button>
          </div>
        </div>

        <div border="~ main rounded-lg" p3 flex="~ col gap-2" :class="isScreenshotSupported ? '' : 'border-orange'">
          <h2>Export as Images</h2>
          <div v-if="!isScreenshotSupported" class="text-orange/100 p-1 mb-2 bg-orange/10 rounded text-sm">
            <span class="i-carbon:warning-alt inline-block mb--.5" />
            Your browser may not support image capturing.
            If you encounter issues, please use a modern Chromium-based browser,
            or export via the CLI.
          </div>
          <div v-if="noSlidesToExport" role="status" class="p-2 bg-orange/10 rounded text-sm">
            No slides to export. Check the range and slide export settings.
          </div>
          <div v-if="pptxMissing" role="alert" class="p-2 bg-orange/10 border border-orange/40 rounded text-sm">
            Browser PPTX export requires the <code>pptxgenjs</code> package. Install it in your project (e.g. <code>npm i -D pptxgenjs</code>) and try again.
          </div>
          <div class="flex flex-col gap-2">
            <button class="slidev-form-button" :disabled="noSlidesToExport" @click="pptx">
              PPTX
            </button>
            <button class="slidev-form-button" :disabled="noSlidesToExport" @click="pngsGz">
              PNGs.gz
            </button>
          </div>
          <div w-full h-1px border="t main" my2 />
          <div class="relative flex flex-col gap-2">
            <div class="flex flex-col gap-2">
              <button v-if="capturedImages" class="slidev-form-button flex justify-center items-center gap-2" @click="capturedImages = null">
                <span class="i-carbon:trash-can inline-block text-xl shrink-0" />
                Clear Captured Images
              </button>
              <button v-else class="slidev-form-button flex justify-center items-center gap-2" :disabled="noSlidesToExport" @click="capturePngs">
                <div class="i-carbon:drop-photo inline-block text-xl shrink-0" />
                Pre-capture slides as Images
              </button>
              <FormItem title="Delay" description="Delay between capturing each slide in milliseconds.<br>Increase this value if slides are captured incompletely. <br>(Not related to PDF export)">
                <input v-model="captureDelay" type="number" step="50" min="50">
              </FormItem>
            </div>
          </div>
        </div>
      </div>
    </div>
    <div id="export-container" ref="export-container" relative>
      <div print:hidden fixed right-5 bottom-5 px2 py0 z-label slidev-glass-effect>
        <span op75>Rendering as {{ capturedImages ? 'Captured Images' : 'DOM' }} </span>
      </div>
      <div v-show="!capturedImages" id="export-content" ref="export-content">
        <PrintSlide v-for="route, index in slides" :key="index" :hidden="!printRange.includes(index + 1)" :route />
      </div>
      <div v-if="capturedImages" id="export-content-images" class="print:hidden grid">
        <div v-for="png, i of capturedImages" :key="i" class="print-slide-container">
          <img :src="png.dataUrl">
        </div>
      </div>
    </div>
    <ExportPdfTip v-model="showExportPdfTip" @print="doPrint" />
  </div>
</template>

<style scoped>
@media not print {
  .export-heading {
    font-size: clamp(1.375rem, 3.5vw, 1.875rem);
    line-height: 1.2;
  }

  #export-container {
    scrollbar-width: thin;
    scroll-behavior: smooth;
    --uno: 'w-full min-w-0 flex-1 overflow-x-hidden md:overflow-y-auto md:max-h-full max-w-300 p-4 sm:p-6';
  }

  #export-content {
    transform: v-bind('`scale(${scale})`');
    margin-bottom: v-bind('contentMarginBottom');
    --uno: origin-tl;
  }

  #export-content,
  #export-content-images {
    --uno: flex flex-col gap-2;
  }
}

@media print {
  #export-content {
    transform: scale(1);
    display: block !important;
  }
}

label {
  font-size: clamp(0.95rem, 2vw, 1.25rem);
  --uno: flex gap-2 items-center select-none;

  span {
    --uno: flex-grow;
  }

  input[type='text'],
  input[type='number'] {
    --uno: min-w-0 flex-1 border border-main rounded px-2 py-1 bg-transparent;
  }
}

h2 {
  --uno: font-500 op-70;
}

.slidev-form-button:disabled {
  --uno: cursor-not-allowed opacity-50;
}

#export-content {
  --uno: pointer-events-none;
}

#export-container {
  --slidev-slide-container-scale: var(--slidev-slide-scale);
}
</style>

<style>
@media print {
  html,
  body,
  #app {
    overflow: unset !important;
  }
}

@media not print {
  #export-content-images .print-slide-container,
  #export-content .print-slide-container {
    --uno: border border-main rounded-md shadow of-hidden;
  }
}
</style>
