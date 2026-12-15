import type { SharedState } from '../state/shared'
import { useHead } from '@unhead/vue'
import { computed, getCurrentInstance, reactive, ref, shallowRef, watch } from 'vue'
import { useRouter } from 'vue-router'
import setups from '#slidev/setups/root'
import { createFixedClicks } from '../composables/useClicks'
import { useEmbeddedControl } from '../composables/useEmbeddedCtrl'
import { useNav } from '../composables/useNav'
import { usePrintStyles } from '../composables/usePrintStyles'
import { injectionClicksContext, injectionCurrentPage, injectionRenderContext, injectionSlidevContext, TRUST_ORIGINS } from '../constants'
import { configs, slidesTitle } from '../env'
import { preloadDeclaredFonts } from '../logic/fonts'
import { getSlidePath } from '../logic/slides'
import { makeId } from '../logic/utils'
import { hmrSkipTransition, syncDirections } from '../state'
import { initDrawingState } from '../state/drawings'
import { initSharedState, onPatch, patch, sharedState } from '../state/shared'

export default function setupRoot() {
  const app = getCurrentInstance()!.appContext.app

  const context = reactive({
    nav: useNav(),
    configs,
    themeConfigs: computed(() => configs.themeConfig),
  })
  app.provide(injectionRenderContext, ref('none' as const))
  app.provide(injectionSlidevContext, context)
  app.provide(injectionCurrentPage, computed(() => context.nav.currentSlideNo))
  app.provide(injectionClicksContext, shallowRef(createFixedClicks()))

  // allows controls from postMessages
  if (__DEV__) {
    // @ts-expect-error expose global
    window.__slidev__ = context
    useEmbeddedControl()
  }

  // User Setups
  for (const setup of setups)
    setup()

  const {
    clicksContext,
    currentSlideNo,
    hasPrimarySlide,
    isNotesViewer,
    isPresenter,
    isPrintMode,
    queryClicks,
  } = useNav()

  useHead({
    title: slidesTitle,
    htmlAttrs: configs.htmlAttrs,
  })

  usePrintStyles()
  preloadDeclaredFonts(configs.fonts)

  initSharedState(`${slidesTitle} - shared`)
  initDrawingState(`${slidesTitle} - drawings`)

  const id = `${location.origin}_${makeId()}`
  const syncType = computed(() => isPresenter.value ? 'presenter' : 'viewer')

  // Position set by shared state (following or joining on load). Standing here is not a
  // local move, so skip sending to avoid slow-connection echoes pulling other windows back.
  let followed: { page: number, clicks: number } | undefined
  // Target of an in-flight follow navigation; the route updates only when it settles.
  let pending: { page: number, clicks: number } | undefined
  // Suppress sends and incoming patches until initial load settles.
  let loading = true

  function canSend() {
    const shouldSend = isPresenter.value
      ? syncDirections.value.presenterSend
      : syncDirections.value.viewerSend

    if (!shouldSend)
      return false
    if (!hasPrimarySlide.value || isNotesViewer.value || isPrintMode.value)
      return false
    // we allow Presenter mode, or Viewer mode from trusted origins to update the shared state
    if (!isPresenter.value && !TRUST_ORIGINS.includes(location.host.split(':')[0]))
      return false
    return true
  }

  // update shared state
  function updateSharedState() {
    if (loading)
      return

    if (followed) {
      if (followed.page === +currentSlideNo.value && followed.clicks === queryClicks.value)
        return
      followed = undefined
    }

    if (!canSend())
      return

    patch('page', +currentSlideNo.value)
    patch('clicks', clicksContext.value.current)
    patch('clicksTotal', clicksContext.value.total)
    patch('lastUpdate', {
      id,
      type: syncType.value,
      time: Date.now(),
    })
  }

  // Keep shared clicksTotal (and clamped clicks from non-slide controllers like /clicker)
  // accurate once a slide mounts, without echoing page/lastUpdate back to other windows.
  function syncSlideClicks() {
    if (loading || pending || !canSend())
      return
    const ctx = clicksContext.value
    if (!ctx.isMounted || +sharedState.page !== +currentSlideNo.value)
      return
    const total = ctx.total
    const current = ctx.current
    const sharedClicks = +sharedState.clicks || 0
    if (sharedClicks > total || sharedClicks < ctx.clicksStart) {
      if (followed && followed.page === +currentSlideNo.value)
        followed = { page: followed.page, clicks: current }
      if (queryClicks.value !== current)
        queryClicks.value = current
      patch('clicks', current)
    }
    if (sharedState.clicksTotal !== total)
      patch('clicksTotal', total)
  }

  const router = useRouter()
  router.afterEach((_to, _from, failure) => {
    // a failed or cancelled navigation moved nothing
    if (!failure)
      updateSharedState()
  })
  watch(clicksContext, updateSharedState)
  watch(
    () => [
      clicksContext.value.isMounted,
      clicksContext.value.total,
      sharedState.page,
      sharedState.clicks,
      sharedState.clicksTotal,
    ],
    syncSlideClicks,
  )

  function canReceive() {
    const enabled = isPresenter.value
      ? syncDirections.value.presenterReceive
      : syncDirections.value.viewerReceive
    return enabled && hasPrimarySlide.value && !isPrintMode.value
  }

  function follow(state: SharedState) {
    const target = { page: +state.page, clicks: +state.clicks || 0 }
    followed = pending = target
    hmrSkipTransition.value = false
    router.replace({
      path: getSlidePath(target.page, isPresenter.value),
      query: {
        ...router.currentRoute.value.query,
        clicks: target.clicks || undefined,
      },
    })
      .finally(() => {
        if (pending === target) {
          pending = undefined
          syncSlideClicks()
        }
      })
  }

  onPatch((state) => {
    if (loading || !canReceive())
      return
    // only this window's own updates are skipped: any other window, presenter or viewer, may lead
    if (state.lastUpdate?.id === id)
      return
    // already there, or on the way there
    const at = pending ?? { page: +currentSlideNo.value, clicks: queryClicks.value }
    if (+state.page === at.page && (+state.clicks || 0) === at.clicks)
      return
    follow(state)
  })

  // Reloads and bare entry URLs (`/` or `/presenter`) join the shared position instead of
  // pulling other windows to slide 1; explicit slide URLs and first loads share their own.
  router.isReady()
    .then(() => {
      loading = false
      const nav = performance.getEntriesByType?.('navigation')[0] as PerformanceNavigationTiming | undefined
      const from = router.currentRoute.value.redirectedFrom
      const join = nav?.type === 'reload' || Boolean(from && !from.params.no)
      if (!join || (__SLIDEV_HAS_SERVER__ && !(+sharedState.page > 0))) {
        updateSharedState()
        return
      }
      if (__SLIDEV_HAS_SERVER__ && canReceive()
        // the URL's clicks: before the slide mounts, the clicks context reads 0
        && (+sharedState.page !== +currentSlideNo.value || (+sharedState.clicks || 0) !== queryClicks.value)) {
        follow(sharedState)
      }
      else {
        followed = { page: +currentSlideNo.value, clicks: queryClicks.value }
      }
    })
}
