import type { ClicksContext } from '@slidev/types'
import type { SharedState } from '../state/shared'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick, reactive, ref } from 'vue'
import setupRoot from './root'

interface HarnessWindowOptions {
  page?: number
  clicks?: number
  clicksMounted?: boolean
  clicksTotal?: number
  reportMounted?: boolean
  isPresenter?: boolean
  hasPrimarySlide?: boolean
  host?: string
  navigationType?: NavigationTimingType
  redirectedFrom?: { path: string, params: Record<string, string> }
  deferReplace?: boolean
  deferReady?: boolean
}

const mocks = vi.hoisted(() => ({
  idSeq: 0,
  nav: null as any,
  router: null as any,
  syncDirections: null as any,
  hmrSkipTransition: null as any,
  sharedState: null as any,
  patchImpl: null as any,
  onPatchImpl: null as any,
}))

vi.mock('vue', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue')>()
  return {
    ...actual,
    getCurrentInstance: () => ({
      appContext: {
        app: {
          provide: vi.fn(),
        },
      },
    }),
  }
})

vi.mock('@unhead/vue', () => ({
  useHead: vi.fn(),
}))
vi.mock('vue-router', () => ({
  useRouter: () => mocks.router,
}))
vi.mock('#slidev/setups/root', () => ({ default: [] }))
vi.mock('../composables/useClicks', () => ({
  createFixedClicks: () => ({}),
}))
vi.mock('../composables/useEmbeddedCtrl', () => ({
  useEmbeddedControl: vi.fn(),
}))
vi.mock('../composables/usePrintStyles', () => ({
  usePrintStyles: vi.fn(),
}))
vi.mock('../composables/useNav', () => ({
  useNav: () => mocks.nav,
}))
vi.mock('../env', () => ({
  configs: { themeConfig: {}, htmlAttrs: {} },
  slidesTitle: 'Test Deck',
}))
vi.mock('../logic/slides', () => ({
  getSlidePath: (no: number | string, presenter = false) => presenter
    ? `/presenter/${no}`
    : `/${no}`,
}))
vi.mock('../logic/utils', () => ({
  makeId: () => `win-${++mocks.idSeq}`,
}))
vi.mock('../state', () => ({
  get hmrSkipTransition() { return mocks.hmrSkipTransition },
  get syncDirections() { return mocks.syncDirections },
}))
vi.mock('../state/drawings', () => ({
  initDrawingState: vi.fn(),
}))
vi.mock('../state/shared', () => ({
  initSharedState: vi.fn(),
  onPatch: (fn: (state: SharedState) => void) => mocks.onPatchImpl(fn),
  patch: (key: keyof SharedState, value: any) => mocks.patchImpl(key, value),
  get sharedState() { return mocks.sharedState },
}))

function createSharedBus(initial: Partial<SharedState> = {}) {
  const state = reactive<SharedState>({
    page: 0,
    clicks: 0,
    clicksTotal: 0,
    timer: {
      status: 'stopped',
      slides: {},
      startedAt: 0,
      pausedAt: 0,
    },
    ...initial,
  })
  const listeners: Array<(state: SharedState) => void> = []
  const writes: Array<{ key: keyof SharedState, value: any }> = []

  return {
    state,
    listeners,
    writes,
    patch(key: keyof SharedState, value: any) {
      writes.push({ key, value })
      ;(state as any)[key] = value
    },
    emit(next?: Partial<SharedState>) {
      if (next)
        Object.assign(state, next)
      for (const fn of listeners)
        fn(state)
    },
  }
}

describe('setupRoot navigation sync', () => {
  const scopes: ReturnType<typeof effectScope>[] = []

  beforeEach(() => {
    mocks.idSeq = 0
    mocks.hmrSkipTransition = ref(false)
    mocks.syncDirections = ref({
      presenterSend: true,
      presenterReceive: true,
      viewerSend: true,
      viewerReceive: true,
    })
    vi.stubGlobal('__DEV__', false)
    vi.stubGlobal('__SLIDEV_HAS_SERVER__', true)
  })

  afterEach(() => {
    while (scopes.length)
      scopes.pop()!.stop()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  async function mountWindow(
    bus: ReturnType<typeof createSharedBus>,
    options: HarnessWindowOptions = {},
  ) {
    const {
      page = 1,
      clicks = 0,
      clicksMounted = true,
      clicksTotal = 5,
      reportMounted = false,
      isPresenter = false,
      hasPrimarySlide = true,
      host = 'localhost:3030',
      navigationType = 'navigate',
      redirectedFrom,
      deferReplace = false,
      deferReady = false,
    } = options

    const currentSlideNo = ref(page)
    const queryClicks = ref(clicks)
    const isMounted = ref(reportMounted && clicksMounted)
    const totalRef = ref(clicksMounted ? clicksTotal : 0)
    const makeClicksContext = () => ({
      get isMounted() {
        return isMounted.value
      },
      clicksStart: 0,
      get current() {
        return clicksMounted
          ? Math.min(Math.max(queryClicks.value, 0), totalRef.value)
          : 0
      },
      get total() { return clicksMounted ? totalRef.value : 0 },
    } as ClicksContext)
    const clicksContext = ref<ClicksContext>(makeClicksContext())

    const isPresenterRef = ref(isPresenter)
    const hasPrimarySlideRef = ref(hasPrimarySlide)

    const currentRoute = ref<any>({
      path: isPresenter
        ? `/presenter/${page}`
        : `/${page}`,
      query: clicks
        ? {
            clicks: String(clicks),
          }
        : {},
      redirectedFrom,
    })

    const afterEachHooks: Array<(to: any, from: any, failure?: any) => void> = []
    const pendingReplaces: Array<{
      to: any
      finish: (failure?: any) => void
    }> = []

    let resolveReady!: () => void
    const readyPromise = deferReady
      ? new Promise<void>((r) => { resolveReady = r })
      : Promise.resolve()

    const applyRoute = (to: { path: string, query?: Record<string, any> }, failure?: any) => {
      const from = currentRoute.value
      if (!failure) {
        const nextPage = Number(to.path.split('/').pop())
        const nextClicks = Number(to.query?.clicks ?? 0)
        const pageChanged = nextPage !== currentSlideNo.value
        currentSlideNo.value = nextPage
        queryClicks.value = nextClicks
        currentRoute.value = {
          path: to.path,
          query: to.query ?? {},
          redirectedFrom: undefined,
        }
        if (pageChanged)
          clicksContext.value = makeClicksContext()
      }
      for (const hook of afterEachHooks)
        hook(currentRoute.value, from, failure)
    }

    const replace = vi.fn((to: { path: string, query?: Record<string, any> }) => {
      if (deferReplace) {
        return new Promise<any>((resolve) => {
          pendingReplaces.push({
            to,
            finish: (failure?: any) => {
              applyRoute(to, failure)
              resolve(failure)
            },
          })
        })
      }
      applyRoute(to)
      return Promise.resolve()
    })

    let windowListener!: (state: SharedState) => void

    mocks.sharedState = bus.state
    mocks.patchImpl = (key: keyof SharedState, value: any) => {
      bus.patch(key, value)
    }
    mocks.onPatchImpl = (fn: (state: SharedState) => void) => {
      windowListener = fn
      bus.listeners.push(fn)
    }
    mocks.nav = {
      clicksContext,
      currentSlideNo,
      hasPrimarySlide: hasPrimarySlideRef,
      isNotesViewer: ref(false),
      isPresenter: isPresenterRef,
      isPrintMode: ref(false),
      queryClicks,
    }
    mocks.router = {
      currentRoute,
      afterEach: (fn: any) => afterEachHooks.push(fn),
      replace,
      isReady: () => readyPromise,
    }

    vi.stubGlobal('location', {
      origin: `http://${host}`,
      host,
    })
    vi.spyOn(performance, 'getEntriesByType').mockImplementation(
      (type: string) => (type === 'navigation'
        ? [
            { type: navigationType },
          ]
        : []) as unknown as PerformanceEntryList,
    )

    const scope = effectScope()
    scopes.push(scope)
    scope.run(() => setupRoot())

    if (!deferReady) {
      await readyPromise
      await nextTick()
    }

    return {
      currentSlideNo,
      queryClicks,
      replace,
      pendingReplaces,
      resolveReady: async () => {
        resolveReady()
        await readyPromise
        await nextTick()
      },
      navigateLocally: async (nextPage: number, nextClicks = 0, failure?: any) => {
        const path = isPresenterRef.value
          ? `/presenter/${nextPage}`
          : `/${nextPage}`
        applyRoute({
          path,
          query: nextClicks
            ? {
                clicks: String(nextClicks),
              }
            : {},
        }, failure)
        await nextTick()
      },
      receivePatch: async (next?: Partial<SharedState>) => {
        if (next)
          Object.assign(bus.state, next)
        windowListener(bus.state)
        await nextTick()
      },
    }
  }

  it('syncs presenter-to-presenter and presenter-to-viewer moves without echoing followed positions', async () => {
    const bus = createSharedBus()
    const presenterA = await mountWindow(bus, { page: 1, isPresenter: true })
    const presenterB = await mountWindow(bus, {
      page: 1,
      isPresenter: true,
      redirectedFrom: { path: '/presenter', params: {} },
    })
    const viewer = await mountWindow(bus, {
      page: 1,
      isPresenter: false,
      redirectedFrom: { path: '/', params: {} },
    })

    bus.writes.length = 0

    // Presenter A moves to slide 4, click 2
    await presenterA.navigateLocally(4, 2)
    expect(bus.writes.some(w => w.key === 'page' && w.value === 4)).toBe(true)
    expect(bus.writes.some(w => w.key === 'clicks' && w.value === 2)).toBe(true)
    expect(bus.state.lastUpdate?.id).toBe('http://localhost:3030_win-1')
    expect(bus.state.lastUpdate?.type).toBe('presenter')

    // Broadcast to all windows (including A's own echo from server)
    bus.writes.length = 0
    bus.emit()
    await nextTick()

    // A skips its own update, B and viewer follow without echoing writes back
    expect(presenterA.replace).not.toHaveBeenCalled()
    expect(presenterB.currentSlideNo.value).toBe(4)
    expect(presenterB.queryClicks.value).toBe(2)
    expect(viewer.currentSlideNo.value).toBe(4)
    expect(viewer.queryClicks.value).toBe(2)
    expect(bus.writes).toEqual([])

    // Trusted viewer now leads to slide 5 -> both presenters follow without echoing
    await viewer.navigateLocally(5, 0)
    expect(bus.writes.some(w => w.key === 'page' && w.value === 5)).toBe(true)
    expect(bus.state.lastUpdate?.id).toBe('http://localhost:3030_win-3')
    expect(bus.state.lastUpdate?.type).toBe('viewer')

    bus.writes.length = 0
    bus.emit()
    await nextTick()

    expect(presenterA.currentSlideNo.value).toBe(5)
    expect(presenterB.currentSlideNo.value).toBe(5)
    expect(bus.writes).toEqual([])
  })

  it('does not send on failed/cancelled navigation or from untrusted viewer origins', async () => {
    const bus = createSharedBus({ page: 1 })
    const presenter = await mountWindow(bus, { page: 1, isPresenter: true })
    bus.writes.length = 0

    await presenter.navigateLocally(2, 0, { type: 8 })
    expect(bus.writes).toEqual([])

    const untrustedViewer = await mountWindow(bus, {
      page: 1,
      isPresenter: false,
      host: 'slides.example.com',
    })
    bus.writes.length = 0

    await untrustedViewer.navigateLocally(3, 0)
    expect(bus.writes).toEqual([])
  })

  it('joins shared position on reload (including different click step before mount) without overwriting other windows', async () => {
    const bus = createSharedBus({
      page: 5,
      clicks: 2,
      lastUpdate: { id: 'other', type: 'presenter', time: 1 },
    })

    // Reloading a stale slide joins slide 5, click 2
    const staleReload = await mountWindow(bus, {
      page: 2,
      clicks: 0,
      clicksMounted: false,
      navigationType: 'reload',
    })
    expect(staleReload.replace).toHaveBeenCalledWith({
      path: '/5',
      query: { clicks: 2 },
    })
    expect(bus.writes).toEqual([])

    // Reloading the same slide at click 0 before mount compares URL clicks and joins click 2
    const clickReload = await mountWindow(bus, {
      page: 5,
      clicks: 0,
      clicksMounted: false,
      navigationType: 'reload',
    })
    expect(clickReload.replace).toHaveBeenCalledWith({
      path: '/5',
      query: { clicks: 2 },
    })
    expect(bus.writes).toEqual([])

    // Reloading already at the shared position does not navigate or echo
    const exactReload = await mountWindow(bus, {
      page: 5,
      clicks: 2,
      clicksMounted: false,
      navigationType: 'reload',
    })
    expect(exactReload.replace).not.toHaveBeenCalled()
    expect(bus.writes).toEqual([])
  })

  it('joins shared position on bare / or /presenter redirect, but honors explicit deep-link URLs', async () => {
    const bus = createSharedBus({
      page: 6,
      clicks: 1,
      lastUpdate: { id: 'other', type: 'presenter', time: 1 },
    })

    const barePresenter = await mountWindow(bus, {
      page: 1,
      isPresenter: true,
      redirectedFrom: { path: '/presenter', params: {} },
    })
    expect(barePresenter.replace).toHaveBeenCalledWith({
      path: '/presenter/6',
      query: { clicks: 1 },
    })
    expect(bus.writes).toEqual([])

    const explicitSlide = await mountWindow(bus, {
      page: 12,
      isPresenter: false,
      navigationType: 'navigate',
    })
    expect(explicitSlide.replace).not.toHaveBeenCalled()
    expect(explicitSlide.currentSlideNo.value).toBe(12)
    expect(bus.writes.some(w => w.key === 'page' && w.value === 12)).toBe(true)
  })

  it('ignores patches arriving before router.isReady() resolves (e.g. Presenter cursor init on mount)', async () => {
    const bus = createSharedBus({
      page: 19,
      clicks: 5,
      lastUpdate: { id: 'prev-tab', type: 'viewer', time: 1 },
    })

    const win = await mountWindow(bus, {
      page: 9,
      isPresenter: true,
      deferReady: true,
    })

    // Simulate Presenter.vue mutating sharedState.cursor before router.isReady() resolves
    await win.receivePatch({ cursor: undefined })
    expect(win.replace).not.toHaveBeenCalled()

    await win.resolveReady()
    expect(win.replace).not.toHaveBeenCalled()
    expect(win.currentSlideNo.value).toBe(9)
    expect(bus.writes.some(w => w.key === 'page' && w.value === 9)).toBe(true)
  })

  it('tracks in-flight pending follows so a quick move back is not dropped as already-there', async () => {
    const bus = createSharedBus({ page: 1 })
    const win = await mountWindow(bus, {
      page: 1,
      isPresenter: true,
      deferReplace: true,
    })
    bus.writes.length = 0

    // Remote moves to slide 2 -> replace starts asynchronously (still at slide 1)
    await win.receivePatch({
      page: 2,
      clicks: 0,
      lastUpdate: { id: 'remote', type: 'presenter', time: 10 },
    })
    expect(win.replace).toHaveBeenCalledTimes(1)
    expect(win.currentSlideNo.value).toBe(1)

    // Before slide 2 arrives, remote moves back to slide 1 -> must NOT be skipped
    await win.receivePatch({
      page: 1,
      clicks: 0,
      lastUpdate: { id: 'remote', type: 'presenter', time: 20 },
    })
    expect(win.replace).toHaveBeenCalledTimes(2)
    expect(win.replace).toHaveBeenLastCalledWith({
      path: '/presenter/1',
      query: { clicks: undefined },
    })

    // First replace cancels, second succeeds -> no echo written
    win.pendingReplaces[0].finish({ type: 8 })
    win.pendingReplaces[1].finish()
    await nextTick()

    expect(win.currentSlideNo.value).toBe(1)
    expect(bus.writes).toEqual([])
  })

  it('ignores same-position patches (such as cursor or timer updates) and non-primary routes', async () => {
    const bus = createSharedBus({ page: 5, clicks: 2 })
    const win = await mountWindow(bus, {
      page: 5,
      clicks: 2,
      clicksMounted: false,
      navigationType: 'reload',
    })
    bus.writes.length = 0

    // Cursor move on same slide/clicks before mount must not trigger router.replace
    await win.receivePatch({
      page: 5,
      clicks: 2,
      cursor: { x: 40, y: 60, style: 'laser' },
      lastUpdate: { id: 'remote', type: 'presenter', time: 10 },
    })
    expect(win.replace).not.toHaveBeenCalled()

    // Loading /overview (hasPrimarySlide: false) must not overwrite sharedState.page with 1
    await mountWindow(bus, {
      page: 1,
      hasPrimarySlide: false,
    })
    expect(bus.writes).toEqual([])
    expect(bus.state.page).toBe(5)
  })

  it('clears followed state when moving locally with sending disabled, so re-enabling sends normally', async () => {
    const bus = createSharedBus({ page: 1 })
    const win = await mountWindow(bus, { page: 1, isPresenter: true })
    bus.writes.length = 0

    // Follow remote to slide 5
    await win.receivePatch({
      page: 5,
      clicks: 0,
      lastUpdate: { id: 'remote', type: 'presenter', time: 10 },
    })
    expect(win.currentSlideNo.value).toBe(5)
    expect(bus.writes).toEqual([])

    // Disable sending and move locally to slide 6
    mocks.syncDirections.value.presenterSend = false
    await win.navigateLocally(6, 0)
    expect(bus.writes).toEqual([])

    // Re-enable sending and move back to slide 5 -> must send slide 5 (not treated as stale followed)
    mocks.syncDirections.value.presenterSend = true
    await win.navigateLocally(5, 0)
    expect(bus.writes.some(w => w.key === 'page' && w.value === 5)).toBe(true)
  })

  it('does not broadcast on bare redirect or reload in static builds, but broadcasts subsequent moves', async () => {
    vi.stubGlobal('__SLIDEV_HAS_SERVER__', false)
    const bus = createSharedBus({ page: 1 })

    const win = await mountWindow(bus, {
      page: 1,
      isPresenter: true,
      redirectedFrom: { path: '/presenter', params: {} },
    })
    expect(bus.writes).toEqual([])

    await win.navigateLocally(2, 0)
    expect(bus.writes.some(w => w.key === 'page' && w.value === 2)).toBe(true)
  })

  it('reports mounted clicksTotal and clamps out-of-range clicks without echoing page or lastUpdate', async () => {
    const bus = createSharedBus({ page: 1, clicks: 0, clicksTotal: 0 })
    const win = await mountWindow(bus, {
      page: 1,
      isPresenter: true,
      clicksTotal: 3,
      reportMounted: true,
    })
    bus.writes.length = 0

    // Non-slide controller (e.g. /clicker) moves to slide 6 with unknown clicksTotal (0)
    await win.receivePatch({
      page: 6,
      clicks: 0,
      clicksTotal: 0,
      lastUpdate: { id: 'clicker-1', type: 'presenter', time: 10 },
    })
    await nextTick()
    expect(win.currentSlideNo.value).toBe(6)
    expect(bus.writes).toEqual([
      { key: 'clicksTotal', value: 3 },
    ])
    expect(bus.state.clicksTotal).toBe(3)

    // Subsequent follow with matching clicksTotal produces zero writes
    bus.writes.length = 0
    await win.receivePatch({
      page: 6,
      clicks: 1,
      clicksTotal: 3,
      lastUpdate: { id: 'clicker-1', type: 'presenter', time: 20 },
    })
    await nextTick()
    expect(bus.writes).toEqual([])

    // Backward jump from /clicker sends CLICKS_MAX -> clamped to slide's total (3) without nav echo
    bus.writes.length = 0
    await win.receivePatch({
      page: 5,
      clicks: 999999,
      clicksTotal: 0,
      lastUpdate: { id: 'clicker-1', type: 'presenter', time: 30 },
    })
    await nextTick()
    expect(win.currentSlideNo.value).toBe(5)
    expect(win.queryClicks.value).toBe(3)
    expect(bus.writes).toEqual([
      { key: 'clicks', value: 3 },
      { key: 'clicksTotal', value: 3 },
    ])
  })
})
