import type { ClicksContext, SlideRoute, TocItem } from '@slidev/types'
import type { ComputedRef, Ref, TransitionGroupProps, WritableComputedRef } from 'vue'
import type { RouteLocationNormalized, Router } from 'vue-router'
import type { NavAxis } from '../logic/transition'
import { clamp } from '@antfu/utils'
import { parseRangeString } from '@slidev/parser/utils'
import { createSharedComposable, injectLocal } from '@vueuse/core'
import { computed, hasInjectionContext, ref, shallowRef, toRaw, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { slides } from '#slidev/slides'
import { CLICKS_MAX, injectionSlidevContext } from '../constants'
import { configs } from '../env'
import { getGridTarget, hasSlideGrid } from '../logic/grid'
import { useRouteQuery } from '../logic/route'
import { getSlide, getSlidePath } from '../logic/slides'
import { getCurrentTransition } from '../logic/transition'
import { hmrSkipTransition } from '../state'
import { createClicksContextBase } from './useClicks'
import { useTocTree } from './useTocTree'

export interface SlidevContextNav {
  slides: Ref<SlideRoute[]>
  total: ComputedRef<number>

  currentPath: ComputedRef<string>
  currentPage: ComputedRef<number>
  currentSlideNo: ComputedRef<number>
  currentSlideRoute: ComputedRef<SlideRoute>
  currentTransition: ComputedRef<TransitionGroupProps | undefined>
  currentLayout: ComputedRef<string>
  currentFrontmatter: ComputedRef<Record<string, any>>

  nextRoute: ComputedRef<SlideRoute>
  prevRoute: ComputedRef<SlideRoute>
  hasNext: ComputedRef<boolean>
  hasPrev: ComputedRef<boolean>
  hasNextSlide: ComputedRef<boolean>
  hasPrevSlide: ComputedRef<boolean>

  clicksContext: ComputedRef<ClicksContext>
  clicks: ComputedRef<number>
  clicksStart: ComputedRef<number>
  clicksTotal: ComputedRef<number>

  /** Whether the presentation uses a 2D grid layout (any slide has `nested: true`) */
  hasGrid: ComputedRef<boolean>
  /** Current column index in the 2D grid (0-indexed) */
  currentGridCol: ComputedRef<number>
  /** Current row index in the 2D grid (0-indexed) */
  currentGridRow: ComputedRef<number>
  /** Whether a previous column exists in the 2D grid */
  hasLeft: ComputedRef<boolean>
  /** Whether a next column exists in the 2D grid */
  hasRight: ComputedRef<boolean>
  /** Whether a previous nested slide exists in the current column */
  hasUp: ComputedRef<boolean>
  /** Whether a next nested slide exists in the current column */
  hasDown: ComputedRef<boolean>

  /** The table of content tree */
  tocTree: ComputedRef<TocItem[]>
  /** The direction of the navigation, 1 for forward, -1 for backward */
  navDirection: Ref<number>
  /** The direction of the clicks, 1 for forward, -1 for backward */
  clicksDirection: Ref<number>
  /** Utility function for open file in editor, only available in dev mode  */
  openInEditor: (url?: string) => Promise<boolean>

  /** Go to next click */
  next: () => Promise<void>
  /** Go to previous click */
  prev: () => Promise<void>
  /** Go to next slide */
  nextSlide: (lastClicks?: boolean) => Promise<void>
  /** Go to previous slide */
  prevSlide: (lastClicks?: boolean) => Promise<void>
  /** Go to slide */
  go: (no: number | string, clicks?: number, force?: boolean) => Promise<void>
  /** Go to the first slide */
  goFirst: () => Promise<void>
  /** Go to the last slide */
  goLast: () => Promise<void>
  /** Go to the previous column in the 2D grid (no-op when not in grid mode) */
  goLeft: () => Promise<void>
  /** Go to the next column in the 2D grid (no-op when not in grid mode) */
  goRight: () => Promise<void>
  /** Go to the previous nested slide in the current column (no-op when not in grid mode) */
  goUp: () => Promise<void>
  /** Go to the next nested slide in the current column (no-op when not in grid mode) */
  goDown: () => Promise<void>

  /** Enter presenter mode */
  enterPresenter: () => void
  /** Exit presenter mode */
  exitPresenter: () => void
}

export interface SlidevContextNavState {
  router: Router
  currentRoute: ComputedRef<RouteLocationNormalized>
  isPrintMode: ComputedRef<boolean>
  isPrintWithClicks: Ref<boolean>
  isEmbedded: ComputedRef<boolean>
  isPlaying: ComputedRef<boolean>
  isPresenter: ComputedRef<boolean>
  isNotesViewer: ComputedRef<boolean>
  isPresenterAvailable: ComputedRef<boolean>
  hasPrimarySlide: ComputedRef<boolean>
  currentSlideNo: ComputedRef<number>
  currentSlideRoute: ComputedRef<SlideRoute>
  clicksContext: ComputedRef<ClicksContext>
  queryClicksRaw: Ref<string>
  queryClicks: WritableComputedRef<number>
  printRange: Ref<number[]>
  getPrimaryClicks: (route: SlideRoute) => ClicksContext
}

export interface SlidevContextNavFull extends SlidevContextNav, SlidevContextNavState { }

export function useLinearTargets(currentNo: Ref<number>, isPrint?: Ref<boolean>) {
  function findTarget(direction: 1 | -1) {
    const routes = slides.value
    for (let no = currentNo.value + direction; no >= 1 && no <= routes.length; no += direction) {
      const route = routes[no - 1]
      if (isPrint?.value || !route.meta.slide.frontmatter.skipInNavigation)
        return route
    }
  }

  return {
    nextTarget: computed(() => findTarget(1)),
    prevTarget: computed(() => findTarget(-1)),
  }
}

export function useNavBase(
  currentSlideRoute: ComputedRef<SlideRoute>,
  clicksContext: ComputedRef<ClicksContext>,
  queryClicks: Ref<number> = ref(0),
  isPresenter: Ref<boolean>,
  isPrint: Ref<boolean>,
  router?: Router,
): SlidevContextNav {
  const total = computed(() => slides.value.length)

  const navDirection = ref(0)
  const navAxis = ref<NavAxis>()
  const clicksDirection = ref(0)
  let lastAdvance = Number.NEGATIVE_INFINITY

  function acceptAdvance() {
    const interval = configs.advanceDebounce
    if (isPrint.value || !Number.isFinite(interval) || interval <= 0)
      return true

    const now = performance.now()
    if (now - lastAdvance < interval)
      return false

    lastAdvance = now
    return true
  }

  const currentPath = computed(() => getSlidePath(currentSlideRoute.value, isPresenter.value))
  const currentSlideNo = computed(() => currentSlideRoute.value.no)
  const currentLayout = computed(() => currentSlideRoute.value.meta?.layout || (currentSlideNo.value === 1
    ? 'cover'
    : 'default'))
  const currentFrontmatter = computed(() => currentSlideRoute.value.meta.slide.frontmatter)

  const hasGrid = computed(() => hasSlideGrid(slides.value))
  const currentGridCol = computed(() => currentSlideRoute.value.meta.slide?.gridCol ?? 0)
  const currentGridRow = computed(() => currentSlideRoute.value.meta.slide?.gridRow ?? 0)
  const hasLeft = computed(() => hasGrid.value && !!getGridTarget(slides.value, currentSlideNo.value, -1, 0))
  const hasRight = computed(() => hasGrid.value && !!getGridTarget(slides.value, currentSlideNo.value, 1, 0))
  const hasUp = computed(() => hasGrid.value && !!getGridTarget(slides.value, currentSlideNo.value, 0, -1))
  const hasDown = computed(() => hasGrid.value && !!getGridTarget(slides.value, currentSlideNo.value, 0, 1))

  const clicks = computed(() => clicksContext.value.current)
  const clicksStart = computed(() => clicksContext.value.clicksStart)
  const clicksTotal = computed(() => clicksContext.value.total)
  const { nextTarget, prevTarget } = useLinearTargets(currentSlideNo, isPrint)
  const nextRoute = computed(() => nextTarget.value ?? currentSlideRoute.value)
  const prevRoute = computed(() => prevTarget.value ?? currentSlideRoute.value)
  const hasNextSlide = computed(() => !!nextTarget.value)
  const hasPrevSlide = computed(() => !!prevTarget.value)
  const hasNext = computed(() => clicks.value < clicksTotal.value || hasNextSlide.value)
  const hasPrev = computed(() => clicks.value > clicksStart.value || hasPrevSlide.value)

  const transitionFrom = shallowRef<SlideRoute>()
  const currentTransition = computed(() => isPrint.value
    ? undefined
    : getCurrentTransition(navDirection.value, currentSlideRoute.value, transitionFrom.value, navAxis.value))

  watch(currentSlideRoute, (next, prev) => {
    transitionFrom.value = prev
    navDirection.value = next.no - prev.no
    navAxis.value = undefined
    if (hasGrid.value) {
      const nextSlide = next.meta.slide
      const prevSlide = prev.meta.slide
      if ((nextSlide?.gridCol ?? 0) !== (prevSlide?.gridCol ?? 0))
        navAxis.value = 'horizontal'
      else if ((nextSlide?.gridRow ?? 0) !== (prevSlide?.gridRow ?? 0))
        navAxis.value = 'vertical'
    }
  })

  async function openInEditor(url?: string) {
    if (!__DEV__)
      return false
    if (url == null) {
      const slide = currentSlideRoute.value?.meta?.slide
      if (!slide)
        return false
      url = `${slide.filepath}:${slide.start}`
    }
    await fetch(`/__open-in-editor?file=${encodeURIComponent(url)}`)
    return true
  }

  const tocTree = useTocTree(
    slides,
    currentSlideNo,
    currentSlideRoute,
  )

  async function next() {
    if (!acceptAdvance())
      return
    clicksDirection.value = 1
    if (clicks.value < clicksTotal.value)
      queryClicks.value = clicks.value + 1
    else
      await moveToSlide(nextTarget.value)
  }

  async function prev() {
    lastAdvance = Number.NEGATIVE_INFINITY
    clicksDirection.value = -1
    if (clicks.value > clicksStart.value)
      queryClicks.value = clicks.value - 1
    else
      await moveToSlide(prevTarget.value, true)
  }

  async function nextSlide(lastClicks = false) {
    if (!acceptAdvance())
      return
    clicksDirection.value = 1
    await moveToSlide(nextTarget.value, lastClicks)
  }

  // Internal navigation must not consume or reset the suppression window.
  async function moveToSlide(target: SlideRoute | undefined, lastClicks = false) {
    if (!target)
      return
    const targetClicks = lastClicks && !isPrint.value
      ? CLICKS_MAX
      : 0
    await navigate(target.no, targetClicks)
  }

  async function prevSlide(lastClicks = false) {
    lastAdvance = Number.NEGATIVE_INFINITY
    clicksDirection.value = -1
    await moveToSlide(prevTarget.value, lastClicks)
  }

  function goFirst() {
    return go(1)
  }

  function goLast() {
    return go(total.value)
  }

  async function goGrid(colDelta: number, rowDelta: number) {
    if (!hasGrid.value)
      return
    const target = getGridTarget(slides.value, currentSlideNo.value, colDelta, rowDelta)
    if (target)
      await go(target.no, 0)
  }

  const goLeft = () => goGrid(-1, 0)
  const goRight = () => goGrid(1, 0)
  const goUp = () => goGrid(0, -1)
  const goDown = () => goGrid(0, 1)

  async function go(no: number | string, clicks: number = 0, force = false) {
    lastAdvance = Number.NEGATIVE_INFINITY
    await navigate(no, clicks, force)
  }

  async function navigate(no: number | string, clicks: number = 0, force = false) {
    hmrSkipTransition.value = false
    const pageChanged = currentSlideNo.value !== no
    const clicksChanged = clicks !== queryClicks.value
    const meta = getSlide(no)?.meta
    const clicksStart = meta?.slide?.frontmatter.clicksStart ?? 0
    clicks = clamp(clicks, clicksStart, meta?.__clicksContext?.total ?? CLICKS_MAX)
    if (force || pageChanged || clicksChanged) {
      await router?.push({
        path: getSlidePath(no, isPresenter.value, router.currentRoute.value.name === 'export'),
        query: {
          ...router.currentRoute.value.query,
          clicks: clicks === 0
            ? undefined
            : clicks.toString(),
          embedded: location.search.includes('embedded')
            ? 'true'
            : undefined,
        },
      })
    }
  }

  function enterPresenter() {
    router?.push({
      path: getSlidePath(currentSlideNo.value, true),
      query: { ...router.currentRoute.value.query },
    })
  }
  function exitPresenter() {
    router?.push({
      path: getSlidePath(currentSlideNo.value, false),
      query: { ...router.currentRoute.value.query },
    })
  }

  return {
    slides,
    total,
    currentPath,
    currentSlideNo,
    currentPage: currentSlideNo,
    currentSlideRoute,
    currentLayout,
    currentFrontmatter,
    currentTransition,
    clicksDirection,
    nextRoute,
    prevRoute,
    clicksContext,
    clicks,
    clicksStart,
    clicksTotal,
    hasNext,
    hasPrev,
    hasNextSlide,
    hasPrevSlide,
    hasGrid,
    currentGridCol,
    currentGridRow,
    hasLeft,
    hasRight,
    hasUp,
    hasDown,
    tocTree,
    navDirection,
    openInEditor,
    next,
    prev,
    go,
    goLast,
    goFirst,
    goLeft,
    goRight,
    goUp,
    goDown,
    nextSlide,
    prevSlide,
    enterPresenter,
    exitPresenter,
  }
}

export function useFixedNav(
  currentSlideRoute: SlideRoute,
  clicksContext: ClicksContext,
): SlidevContextNav {
  const noop = async () => { }
  return {
    ...useNavBase(
      computed(() => currentSlideRoute),
      computed(() => clicksContext),
      ref(CLICKS_MAX),
      ref(false),
      ref(true),
    ),
    next: noop,
    prev: noop,
    nextSlide: noop,
    prevSlide: noop,
    goFirst: noop,
    goLast: noop,
    go: noop,
    goLeft: noop,
    goRight: noop,
    goUp: noop,
    goDown: noop,
  }
}

const useNavState = createSharedComposable((): SlidevContextNavState => {
  const router = useRouter()
  const currentRoute = useRoute()

  const query = computed(() => {
    // eslint-disable-next-line ts/no-unused-expressions
    router?.currentRoute?.value?.query
    return new URLSearchParams(location.search)
  })
  const isPrintMode = computed(() => query.value.has('print') || currentRoute.name === 'export')
  const isPrintWithClicks = ref(query.value.get('print') === 'clicks')
  const isEmbedded = computed(() => query.value.has('embedded'))
  const isPlaying = computed(() => currentRoute.name === 'play')
  const isPresenter = computed(() => currentRoute.name === 'presenter')
  const isNotesViewer = computed(() => currentRoute.name === 'notes')
  const isPresenterAvailable = computed(() => !isPresenter.value && (!configs.remote || query.value.get('password') === configs.remote))
  const hasPrimarySlide = computed(() => !!currentRoute.params.no)
  const currentSlideNo = computed(() => hasPrimarySlide.value
    ? getSlide(currentRoute.params.no as string)?.no ?? 1
    : 1)
  const currentSlideRoute = computed(() => slides.value[currentSlideNo.value - 1])

  // The router may still be resolving, and hash exports put the query before the hash.
  const routeRange = currentRoute?.query?.range
  const initialRange = typeof routeRange === 'string'
    ? routeRange
    : query.value.get('range') ?? undefined
  const printRange = ref(parseRangeString(slides.value.length, initialRange))

  const queryClicksRaw = useRouteQuery<string>('clicks', '0')

  const clicksContext = computed(() => getPrimaryClicks(currentSlideRoute.value))

  const queryClicks = computed({
    get() {
      let v = +(queryClicksRaw.value || 0)
      if (Number.isNaN(v))
        v = 0
      return v
    },
    set(v) {
      hmrSkipTransition.value = false
      queryClicksRaw.value = v.toString()
    },
  })

  function getPrimaryClicks(
    route: SlideRoute,
  ): ClicksContext {
    if (route?.meta?.__clicksContext)
      return route.meta.__clicksContext

    const thisNo = route.no
    const context = createClicksContextBase(
      computed({
        get() {
          if (currentSlideNo.value === thisNo)
            return Math.max(+(queryClicksRaw.value ?? 0), context.clicksStart)
          else if (currentSlideNo.value > thisNo)
            return CLICKS_MAX
          else
            return context.clicksStart
        },
        set(v) {
          if (currentSlideNo.value === thisNo)
            queryClicksRaw.value = v.toString()
        },
      }),
      route?.meta.slide?.frontmatter.clicksStart ?? 0,
      route?.meta.clicks,
    )

    if (route?.meta)
      route.meta.__clicksContext = context

    return context
  }

  return {
    router,
    currentRoute: computed(() => currentRoute),
    isPrintMode,
    isPrintWithClicks,
    isEmbedded,
    isPlaying,
    isPresenter,
    isNotesViewer,
    isPresenterAvailable,
    hasPrimarySlide,
    currentSlideNo,
    currentSlideRoute,
    clicksContext,
    queryClicksRaw,
    queryClicks,
    printRange,
    getPrimaryClicks,
  }
})

const useSharedNav = createSharedComposable((): SlidevContextNavFull => {
  const state = useNavState()
  const router = useRouter()

  const nav = useNavBase(
    state.currentSlideRoute,
    state.clicksContext,
    state.queryClicks,
    state.isPresenter,
    state.isPrintMode,
    router,
  )

  watch(
    [nav.total, state.currentRoute],
    async () => {
      const no = state.currentRoute.value.params.no as string
      if (state.hasPrimarySlide.value && !getSlide(no)) {
        if (no && no !== 'index.html') {
          // The current slide may has been removed. Redirect to the last slide.
          await nav.go(nav.total.value, 0, true)
        }
        else {
          // Redirect to the first slide
          await nav.go(1, 0, true)
        }
      }
    },
    { flush: 'pre', immediate: true },
  )

  return {
    ...nav,
    ...state,
  }
})

// HMR re-runs this module for the updated slide. Keep the nav created in `setupRoot()`.
const useAppNav: typeof useSharedNav = import.meta.hot
  ? (import.meta.hot.data.useSharedNav ??= useSharedNav)
  : useSharedNav

export function useNav(): SlidevContextNavFull {
  const nav = useAppNav()
  // `useNav()` is also called outside of `setup()`, most notably from the
  // `mounted`/`created` hooks of the `v-motion` and `v-mark` directives.
  // `injectLocal` throws there, and there is no slide-local context to read
  // anyway, so fall back to the shared nav.
  const context = hasInjectionContext()
    ? injectLocal(injectionSlidevContext, undefined)
    : undefined
  if (!context)
    return nav

  const localNav = toRaw(context).nav as unknown as SlidevContextNav
  return {
    ...nav,
    ...localNav,
  }
}
