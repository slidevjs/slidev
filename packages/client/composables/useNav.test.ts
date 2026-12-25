import type { ClicksContext, Frontmatter, SlideRoute } from '@slidev/types'
import type { Router } from 'vue-router'
import type { SlidevContextNav } from './useNav'
import { renderToString } from '@vue/server-renderer'
import { provideLocal } from '@vueuse/core'
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { computed, createSSRApp, defineComponent, h, nextTick, reactive, ref } from 'vue'
import { useRoute } from 'vue-router'
import { slides } from '#slidev/slides'
import { injectionSlidevContext } from '../constants'
import { configs } from '../env'
import { createClicksContextBase } from './useClicks'
import { useFixedNav, useNav, useNavBase } from './useNav'

vi.mock('#slidev/slides', async () => {
  const { ref } = await import('vue')
  return {
    slides: ref([
      {
        no: 1,
        meta: {
          slide: {
            frontmatter: { title: 'First' },
          },
        },
      },
      {
        no: 2,
        meta: {
          slide: {
            frontmatter: { title: 'Second' },
          },
        },
      },
    ]),
  }
})

vi.mock('../env', async () => {
  const { ref } = await import('vue')
  return {
    configs: { remote: false },
    slideAspect: ref(16 / 9),
  }
})

vi.mock('../state', async () => {
  const { ref } = await import('vue')
  return {
    hmrSkipTransition: ref(false),
  }
})

vi.mock('vue-router', async () => {
  const { reactive, ref } = await import('vue')
  const route = reactive({
    name: 'export',
    params: { no: '1' },
    query: {},
  })
  const router = {
    currentRoute: ref(route),
    push: vi.fn(),
    replace: vi.fn(),
  }
  return {
    useRoute: () => route,
    useRouter: () => router,
  }
})

function route(no: number, frontmatter: Record<string, any>): SlideRoute {
  return {
    no,
    meta: {
      slide: { frontmatter },
    },
  } as unknown as SlideRoute
}

describe('useNavBase', () => {
  it('exposes reactive frontmatter for the current slide', () => {
    const currentRoute = ref(route(1, { title: 'Intro', section: 'start' }))
    const nav = useNavBase(
      computed(() => currentRoute.value),
      computed(() => ({ current: 0, clicksStart: 0, total: 0 }) as ClicksContext),
      ref(0),
      ref(false),
      ref(false),
    )

    expect(nav.currentFrontmatter.value).toEqual({
      title: 'Intro',
      section: 'start',
    })

    currentRoute.value = route(2, { title: 'Details', section: 'body' })

    expect(nav.currentFrontmatter.value).toEqual({
      title: 'Details',
      section: 'body',
    })
  })

  it('uses the slide-local navigation context while rendering exported slides', async () => {
    vi.stubGlobal('location', { search: '' })
    let observedNav: SlidevContextNav | undefined
    const localNav = {
      currentSlideNo: computed(() => 2),
      currentPage: computed(() => 2),
      currentSlideRoute: computed(() => route(2, { title: 'Second' })),
      tocTree: computed(() => [
        { no: 1, active: false },
        { no: 2, active: true },
      ]),
    } as unknown as SlidevContextNav

    const Child = defineComponent({
      setup() {
        observedNav = useNav()
        return () => h('span')
      },
    })
    const App = defineComponent({
      setup() {
        provideLocal(injectionSlidevContext, reactive({
          nav: localNav,
          configs: {},
          themeConfigs: {},
        }) as any)
        return () => h(Child)
      },
    })

    await renderToString(createSSRApp(App))

    expect(observedNav?.currentSlideNo.value).toBe(2)
    expect(observedNav?.currentSlideRoute.value.meta.slide.frontmatter.title).toBe('Second')
    expect(observedNav?.tocTree.value[1].active).toBe(true)
  })

  it('falls back to the shared nav when there is no injection context', () => {
    // Directive hooks such as `v-motion`'s and `v-mark`'s `mounted` call
    // `useNav()` while no component instance is current. There is no
    // slide-local context to read there, so the shared nav is the answer.
    vi.stubGlobal('location', { search: '' })

    expect(() => useNav()).not.toThrow()
    expect(useNav().currentSlideNo.value).toBe(1)
  })
})

describe('grid transitions', () => {
  function gridRoute(no: number, gridCol: number, gridRow: number, transition = 'slide-left'): SlideRoute {
    return {
      no,
      meta: {
        transition,
        slide: { gridCol, gridRow, frontmatter: {} },
      },
    } as unknown as SlideRoute
  }

  const gridSlides = [
    gridRoute(1, 0, 0),
    gridRoute(2, 0, 1),
    gridRoute(3, 1, 0),
    gridRoute(4, 1, 1),
  ]
  const originalSlides = slides.value

  beforeEach(() => {
    slides.value = gridSlides
  })

  afterEach(() => {
    slides.value = originalSlides
  })

  function navigate(from: number, to: number, deck = gridSlides) {
    slides.value = deck
    const currentRoute = ref(deck[from - 1])
    const nav = useNavBase(
      computed(() => currentRoute.value),
      computed(() => ({ current: 0, clicksStart: 0, total: 0 }) as ClicksContext),
      ref(0),
      ref(false),
      ref(false),
    )
    currentRoute.value = deck[to - 1]
    return nextTick().then(() => nav)
  }

  it('slides vertically between nested slides of a column', async () => {
    const down = await navigate(1, 2)
    expect(down.navDirection.value).toBe(1)
    expect(down.currentTransition.value?.name).toBe('slide-up')

    const up = await navigate(2, 1)
    expect(up.navDirection.value).toBe(-1)
    expect(up.currentTransition.value?.name).toBe('slide-down')
  })

  it('slides horizontally between columns and on diagonal jumps', async () => {
    const right = await navigate(2, 3)
    expect(right.navDirection.value).toBe(1)
    expect(right.currentTransition.value?.name).toBe('slide-left')

    const left = await navigate(3, 1)
    expect(left.navDirection.value).toBe(-2)
    expect(left.currentTransition.value?.name).toBe('slide-right')

    const diagonalForward = await navigate(1, 4)
    expect(diagonalForward.currentTransition.value?.name).toBe('slide-left')

    const diagonalBackward = await navigate(4, 1)
    expect(diagonalBackward.currentTransition.value?.name).toBe('slide-right')
  })

  it('uses the transition of the slide being left when jumping over nested slides', async () => {
    const detail = gridRoute(2, 0, 1, 'fade-out')
    const extra = gridRoute(3, 0, 2, 'fade')
    extra.meta.slide.frontmatter.skipInNavigation = true
    const deck = [
      gridSlides[0],
      detail,
      extra,
      gridRoute(4, 1, 0),
    ]
    const direct = await navigate(3, 4, deck)
    expect(direct.currentTransition.value?.name).toBe('fade')
    const linear = await navigate(2, 4, deck)
    expect(linear.currentTransition.value?.name).toBe('fade-out')
    const horizontal = await navigate(1, 4, deck)
    expect(horizontal.currentTransition.value?.name).toBe('slide-left')
  })

  it('does not remap slide transitions in linear decks without nested slides', async () => {
    const linearSlides = [
      gridRoute(1, 0, 0, 'slide-up'),
      gridRoute(2, 1, 0, 'slide-up'),
    ]
    const forward = await navigate(1, 2, linearSlides)
    expect(forward.currentTransition.value?.name).toBe('slide-up')

    const backward = await navigate(2, 1, linearSlides)
    expect(backward.currentTransition.value?.name).toBe('slide-down')
  })
})

describe('printRange', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    useRoute().query = {}
  })

  it('reads the initial range from the print URL before the router is ready', async () => {
    vi.stubGlobal('location', { search: '?print=clicks&range=2' })

    const { printRange } = useNav()
    expect(printRange.value).toEqual([2])

    // Resolving the route must not overwrite a manual selection in /export.
    printRange.value = [1]
    useRoute().query = { range: '2' }
    await nextTick()
    expect(printRange.value).toEqual([1])
  })

  it('respects a range supplied by the route alone', () => {
    vi.stubGlobal('location', { search: '' })
    useRoute().query = { range: '1' }

    expect(useNav().printRange.value).toEqual([1])
  })
})

function setupDeck(deck: Frontmatter[], print = false) {
  const originalSlides = slides.value
  slides.value = deck.map((frontmatter, index) => route(index + 1, frontmatter))
  onTestFinished(() => {
    slides.value = originalSlides
  })
  const current = ref(slides.value[0])
  const queryClicks = ref(deck[0].clicksStart ?? 0)
  const router = {
    currentRoute: ref({ name: 'play', query: {} }),
    push: vi.fn(({ path, query }) => {
      current.value = slides.value[Number(path.slice(1)) - 1]
      queryClicks.value = Number(query.clicks ?? 0)
    }),
  }
  const nav = useNavBase(
    computed(() => current.value),
    computed(() => {
      const { clicksStart, clicks } = deck[current.value.no - 1]
      return createClicksContextBase(queryClicks, clicksStart, clicks ?? 0)
    }),
    queryClicks,
    ref(false),
    ref(print),
    router as unknown as Router,
  )
  return { nav, queryClicks, router }
}

describe('linear navigation', () => {
  const optional = { skipInNavigation: true }

  beforeEach(() => {
    vi.stubGlobal('location', { search: '' })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('keeps optional slides in the local navigation context of printed slides', () => {
    const { nav } = setupDeck([{}, optional])
    const printed = useFixedNav(nav.currentSlideRoute.value, nav.clicksContext.value)
    expect(nav.hasNext.value).toBe(false)
    expect(printed.hasNext.value).toBe(true)
    expect(printed.nextRoute.value.no).toBe(2)
  })

  it('finishes clicks before skipping consecutive optional slides in either direction', async () => {
    const { nav } = setupDeck([
      { clicks: 1 },
      optional,
      optional,
      { clicksStart: 2, clicks: 3 },
    ])
    expect(nav.total.value).toBe(4)
    expect(nav.nextRoute.value.no).toBe(4)
    expect(nav.hasNextSlide.value).toBe(true)
    await nav.next()
    expect(nav.currentPage.value).toBe(1)
    expect(nav.clicks.value).toBe(1)
    await nav.next()
    expect(nav.currentPage.value).toBe(4)
    expect(nav.clicks.value).toBe(2)
    expect(nav.prevRoute.value.no).toBe(1)
    expect(nav.hasPrevSlide.value).toBe(true)
    await nav.next()
    expect(nav.clicks.value).toBe(3)
    await nav.prev()
    expect(nav.currentPage.value).toBe(4)
    expect(nav.clicks.value).toBe(2)
    await nav.prev()
    expect(nav.currentPage.value).toBe(1)
    expect(nav.clicks.value).toBe(1)
  })

  it('keeps optional slides addressable and skips them with slide-only controls', async () => {
    const { nav } = setupDeck([
      { clicks: 1 },
      optional,
      optional,
      {},
    ])
    await nav.nextSlide()
    expect(nav.currentPage.value).toBe(4)
    await nav.prevSlide()
    expect(nav.currentPage.value).toBe(1)
    expect(nav.clicks.value).toBe(0)
    await nav.go(2)
    expect(nav.currentPage.value).toBe(2)
    await nav.next()
    expect(nav.currentPage.value).toBe(4)
  })

  it.each([false, true])('stops at both boundaries with only optional neighbors (current optional: %s)', async (skipInNavigation) => {
    const { nav, router } = setupDeck([
      optional,
      { skipInNavigation, clicksStart: 2, clicks: 3 },
      optional,
    ])
    await nav.go(2)
    expect(nav.prevRoute.value.no).toBe(2)
    expect(nav.nextRoute.value.no).toBe(2)
    expect(nav.hasNextSlide.value).toBe(false)
    expect(nav.hasPrev.value).toBe(false)
    expect(nav.hasNext.value).toBe(true)
    await nav.prev()
    await nav.next()
    expect(nav.clicks.value).toBe(3)
    expect(nav.hasPrevSlide.value).toBe(false)
    expect(nav.hasPrev.value).toBe(true)
    expect(nav.hasNext.value).toBe(false)
    await nav.next()
    await nav.nextSlide()
    await nav.prevSlide()
    expect(router.push).toHaveBeenCalledTimes(1)
  })
})

describe('advanceDebounce', () => {
  let now: number

  beforeEach(() => {
    now = 0
    configs.advanceDebounce = 100
    vi.spyOn(performance, 'now').mockImplementation(() => now)
    vi.stubGlobal('location', { search: '' })
  })

  afterEach(() => {
    configs.advanceDebounce = 0
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  function createNav(totals = [3, 3], start = 0, print = false) {
    const deck: Frontmatter[] = totals.map(clicks => ({ clicks }))
    deck[0].clicksStart = start
    return setupDeck(deck, print)
  }

  it('advances immediately and drops duplicates without trailing work or extending the window', async () => {
    const { nav, queryClicks } = createNav()
    const first = nav.next()
    expect(queryClicks.value).toBe(1)
    await first
    now = 40
    await nav.next()
    now = 99
    await nav.next()
    expect(queryClicks.value).toBe(1)
    now = 100
    await nav.next()
    expect(queryClicks.value).toBe(2)
    now = 1000
    expect(queryClicks.value).toBe(2)
    await nav.next()
    expect(queryClicks.value).toBe(3)
  })

  it.each([
    undefined,
    0,
    -1,
    Number.NaN,
    Number.POSITIVE_INFINITY,
  ])('leaves navigation unrestricted with %s', async (interval) => {
    Object.assign(configs, { advanceDebounce: interval })
    const { nav, queryClicks } = createNav()
    await nav.next()
    await nav.next()
    expect(queryClicks.value).toBe(2)
    await nav.nextSlide()
    expect(nav.currentSlideNo.value).toBe(2)
  })

  it('supports a configurable window', async () => {
    configs.advanceDebounce = 250
    const { nav, queryClicks } = createNav()
    await nav.next()
    now = 100
    await nav.next()
    expect(queryClicks.value).toBe(1)
    now = 250
    await nav.next()
    expect(queryClicks.value).toBe(2)
  })

  it('shares the window between click advances and slide advances', async () => {
    const { nav, queryClicks } = createNav()
    await nav.next()
    now = 30
    await nav.nextSlide()
    expect(nav.currentSlideNo.value).toBe(1)
    now = 100
    await nav.nextSlide()
    expect(nav.currentSlideNo.value).toBe(2)
    now = 130
    await nav.next()
    expect(queryClicks.value).toBe(0)
    now = 200
    await nav.next()
    expect(queryClicks.value).toBe(1)
  })

  it('does not double-guard next at a slide boundary or reset on the route change', async () => {
    const { nav, queryClicks, router } = createNav([0, 3])
    await nav.next()
    expect(nav.currentSlideNo.value).toBe(2)
    expect(router.push).toHaveBeenCalledTimes(1)
    now = 50
    await nav.next()
    expect(queryClicks.value).toBe(0)
    now = 100
    await nav.next()
    expect(queryClicks.value).toBe(1)
  })

  it('reserves the window before asynchronous routing completes', async () => {
    const { nav, router } = createNav([0, 0])
    let finish!: () => void
    router.push.mockImplementationOnce(() => new Promise<void>((resolve) => {
      finish = resolve
    }))
    const first = nav.next()
    now = 30
    await nav.nextSlide()
    expect(router.push).toHaveBeenCalledTimes(1)
    finish()
    await first
  })

  it('preserves click offsets, the final build, and the end of the deck', async () => {
    const { nav, queryClicks, router } = createNav([3, 0], 2)
    await nav.next()
    expect(queryClicks.value).toBe(3)
    now = 30
    await nav.next()
    expect(nav.currentSlideNo.value).toBe(1)
    now = 100
    await nav.next()
    expect(nav.currentSlideNo.value).toBe(2)
    now = 200
    await nav.next()
    await nav.nextSlide()
    expect(router.push).toHaveBeenCalledTimes(1)
  })

  it('allows backward clicks immediately and an immediate corrective advance', async () => {
    const { nav, queryClicks } = createNav()
    await nav.next()
    now = 10
    await nav.prev()
    expect(queryClicks.value).toBe(0)
    expect(nav.clicksDirection.value).toBe(-1)
    await nav.next()
    expect(queryClicks.value).toBe(1)
  })

  it.each(['prevSlide', 'go', 'goFirst', 'goLast'] as const)('resets after %s', async (action) => {
    const { nav, queryClicks } = createNav()
    await nav.nextSlide()
    now = 10
    if (action === 'go')
      await nav.go(1)
    else
      await nav[action]()
    await nav.next()
    expect(queryClicks.value).toBe(1)
  })

  it('never suppresses consecutive backward navigation', async () => {
    const { nav, queryClicks } = createNav()
    await nav.go(2, 3)
    await nav.prev()
    await nav.prev()
    expect(queryClicks.value).toBe(1)
    await nav.prevSlide()
    expect(nav.currentSlideNo.value).toBe(1)
    await nav.prevSlide()
    expect(nav.currentSlideNo.value).toBe(1)
  })

  it('preserves nextSlide(true)', async () => {
    const { nav, router } = createNav()
    await nav.nextSlide(true)
    expect(router.push.mock.calls[0][0].query.clicks).toBe('999999')
  })

  it('does not suppress navigation in print/export mode', async () => {
    const { nav, queryClicks } = createNav([3, 3], 0, true)
    await nav.next()
    await nav.next()
    expect(queryClicks.value).toBe(2)
    await nav.nextSlide()
    expect(nav.currentSlideNo.value).toBe(2)
  })

  it('keeps independent navigation contexts independent', async () => {
    const first = createNav()
    const second = createNav()
    await first.nav.next()
    await second.nav.next()
    expect(first.queryClicks.value).toBe(1)
    expect(second.queryClicks.value).toBe(1)
  })
})
