import type { SlideRoute } from '@slidev/types'
import type { Component, RendererElement, RendererNode } from 'vue'
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { computed, createRenderer, nextTick, ref, ssrContextKey } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { slides } from '#slidev/slides'
import { useNav } from '../composables/useNav'
import { startScreenshotSession } from '../logic/screenshot'
import ExportPage from './export.vue'

vi.mock('../composables/useNav', { spy: true })
vi.mock('#slidev/slides', () => ({
  slides: ref([]),
}))
vi.mock('../logic/screenshot', () => ({
  startScreenshotSession: vi.fn(),
  isScreenshotSupported: true,
}))
vi.mock('../env', () => ({
  configs: {},
  slideWidth: ref(980),
  slideHeight: ref(552),
  slidesTitle: 'Test',
}))
vi.mock('../state', () => ({
  hmrSkipTransition: ref(false),
  captureDelay: ref(0),
  skipExportPdfTip: ref(false),
}))
vi.mock('../composables/useDarkMode', () => ({
  useDarkMode: () => ({
    isDark: ref(false),
  }),
}))
vi.mock('../internals/PrintSlide.vue', () => ({ default: {} }))
vi.mock('../internals/ExportPdfTip.vue', () => ({ default: {} }))
vi.mock('./play.vue', () => ({ default: {} }))
vi.mock('@unhead/vue', () => ({
  useHead: vi.fn(),
}))
vi.mock('@antfu/utils', async original => ({
  ...await original(),
  // Allow pending router and click updates to settle between frames.
  sleep: () => new Promise<void>(resolve => setImmediate(resolve)),
}))

function noop() {}
const renderer = createRenderer<RendererNode, RendererElement>({
  createElement: () => ({}),
  createText: () => ({}),
  createComment: () => ({}),
  setText: noop,
  setElementText: noop,
  insert: noop,
  remove: noop,
  patchProp: noop,
  parentNode: () => null,
  nextSibling: () => null,
})

interface Frame { slideIndex: number, clickIndex: number, dataUrl: string }
interface Slide { clicks?: number, clicksStart?: number, export?: unknown, measuredClicks?: number, skipInNavigation?: boolean }

afterEach(() => {
  vi.useRealTimers()
  vi.clearAllMocks()
  vi.unstubAllGlobals()
})

async function exporter(range: number[], withClicks = false, deck: Slide[] = [
  {},
  { clicks: 2 },
  {},
]) {
  vi.stubGlobal('window', {
    navigator: { userAgent: 'Chrome' },
  })
  vi.stubGlobal('document', {
    getElementById: () => ({}),
  })
  vi.stubGlobal('location', { search: '' })
  vi.stubGlobal('__DEV__', false)
  slides.value = deck.map(({ measuredClicks: _, ...frontmatter }, i) => ({
    no: i + 1,
    meta: {
      clicks: frontmatter.clicks,
      slide: { frontmatter },
    },
  } as SlideRoute))
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { name: 'export', path: '/export/:no?', component: ExportPage },
    ],
  })
  await router.push('/export')
  let nav!: ReturnType<typeof useNav>
  let page!: {
    capturePngs: () => Promise<Frame[]>
    pptx: () => Promise<void>
    pngsGz: () => Promise<void>
    rangesRaw: string
  }
  vi.mocked(startScreenshotSession).mockResolvedValue({
    isActive: computed(() => true),
    screenshot: () => `${nav.currentSlideNo.value}:${nav.clicks.value}`,
    dispose: noop,
  })

  // Exercise the page's setup, navigation and cache watchers without a DOM.
  const app = renderer.createApp({
    ...ExportPage,
    render(_ctx: unknown, _cache: unknown, _props: unknown, setup: typeof page) {
      page = setup
      return null
    },
    created() {
      // VueUse does not share composables in SSR. Use the instance from the page.
      nav = vi.mocked(useNav).mock.results.at(-1)!.value
      nav.printRange.value = range
      nav.isPrintWithClicks.value = withClicks
      deck.forEach(({ measuredClicks }, i) => {
        if (measuredClicks) {
          const context = nav.getPrimaryClicks(slides.value[i])
          context.register({} as Element, { max: measuredClicks, delta: measuredClicks })
          context.setup()
        }
      })
    },
  } as Component)
  app.use(router)
  app.provide(ssrContextKey, {
    modules: new Set(),
  })
  app.mount({})
  onTestFinished(() => app.unmount())
  return {
    capturePngs: page.capturePngs,
    pptx: page.pptx,
    pngsGz: page.pngsGz,
    setRange: (value: string) => { page.rangesRaw = value },
    printRange: nav.printRange,
    isPrintWithClicks: nav.isPrintWithClicks,
  }
}

describe('browser export capture', () => {
  it('includes optional slides unless export is disabled', async () => {
    const { capturePngs } = await exporter([1, 2, 3], false, [
      {},
      { skipInNavigation: true },
      { skipInNavigation: true, export: false },
    ])
    expect(await capturePngs()).toEqual([
      { slideIndex: 0, clickIndex: 0, dataUrl: '1:0' },
      { slideIndex: 1, clickIndex: 0, dataUrl: '2:0' },
    ])
  })

  it('captures only the final state of each selected slide', async () => {
    const { capturePngs } = await exporter([2, 3])
    expect(await capturePngs()).toEqual([
      { slideIndex: 1, clickIndex: 2, dataUrl: '2:2' },
      { slideIndex: 2, clickIndex: 0, dataUrl: '3:0' },
    ])
  })

  it('keeps each selected click paired with its original slide index', async () => {
    const { capturePngs } = await exporter([2, 3], true)
    expect(await capturePngs()).toEqual([
      { slideIndex: 1, clickIndex: 0, dataUrl: '2:0' },
      { slideIndex: 1, clickIndex: 1, dataUrl: '2:1' },
      { slideIndex: 1, clickIndex: 2, dataUrl: '2:2' },
      { slideIndex: 2, clickIndex: 0, dataUrl: '3:0' },
    ])
  })

  it('skips screen sharing and downloads for an empty range', async () => {
    const { capturePngs, pptx, pngsGz } = await exporter([])
    expect(await capturePngs()).toEqual([])

    const download = vi.fn()
    vi.stubGlobal('document', {
      createElement: () => ({ click: download }),
    })
    await pptx()
    await pngsGz()
    expect(startScreenshotSession).not.toHaveBeenCalled()
    expect(download).not.toHaveBeenCalled()
  })

  it('skips a fully excluded selection and accepts a new range immediately', async () => {
    const { capturePngs, setRange } = await exporter([1, 2], true, [
      { export: false },
      {
        export: { clicks: [] },
      },
      {},
    ])
    expect(await capturePngs()).toEqual([])
    expect(startScreenshotSession).not.toHaveBeenCalled()

    setRange('3')
    expect(await capturePngs()).toEqual([
      { slideIndex: 2, clickIndex: 0, dataUrl: '3:0' },
    ])
  })

  it('skips gaps and recaptures after changing the range and click setting', async () => {
    const { capturePngs, printRange, isPrintWithClicks } = await exporter([1, 3])
    expect((await capturePngs()).map(f => f.dataUrl)).toEqual(['1:0', '3:0'])
    printRange.value = [2]
    await nextTick()
    expect((await capturePngs()).map(f => f.dataUrl)).toEqual(['2:2'])
    isPrintWithClicks.value = true
    await nextTick()
    expect((await capturePngs()).map(f => f.dataUrl)).toEqual(['2:0', '2:1', '2:2'])
  })

  it('applies pending range input before reusing captured images', async () => {
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout'],
    })
    const { capturePngs, setRange } = await exporter([1, 2, 3])
    expect((await capturePngs()).map(f => f.dataUrl)).toEqual(['1:0', '2:2', '3:0'])

    setRange('2-3')
    expect((await capturePngs()).map(f => f.dataUrl)).toEqual(['2:2', '3:0'])

    // The pending debounce must not invalidate the fresh capture later.
    await vi.advanceTimersByTimeAsync(300)
    expect((await capturePngs()).map(f => f.dataUrl)).toEqual(['2:2', '3:0'])
    expect(startScreenshotSession).toHaveBeenCalledTimes(2)
  })

  it('respects slide exclusions, explicit steps and nonzero starts', async () => {
    const { capturePngs } = await exporter([1, 2, 3], true, [
      { export: false },
      {
        clicksStart: 1,
        clicks: 3,
        export: {
          clicks: [0, 3],
        },
      },
      {
        clicks: 2,
        export: { clicks: 'last' },
      },
    ])
    expect((await capturePngs()).map(f => f.dataUrl)).toEqual(['2:1', '2:3', '3:2'])
  })

  it('uses the measured click total when no count is declared', async () => {
    const { capturePngs } = await exporter([1], false, [
      {
        measuredClicks: 2,
        export: {
          clicks: [0, 'last'],
        },
      },
    ])
    expect((await capturePngs()).map(f => f.dataUrl)).toEqual(['1:0', '1:2'])
  })
})
