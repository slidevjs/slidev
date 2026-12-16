import type { AnimationParams, JSAnimation, TargetsParam, Timeline, TimelineParams } from 'animejs'
import type { MaybeRefOrGetter, ShallowRef } from 'vue'
import { useNav } from '@slidev/client'
import { injectionClicksContext, injectionCurrentPage, injectionRenderContext } from '@slidev/client/constants.ts'
import { makeId } from '@slidev/client/logic/utils.ts'
import { animate, createTimeline } from 'animejs'
import { computed, inject, onMounted, onScopeDispose, shallowRef, toValue, watch } from 'vue'

export type AnimeTargetSource = MaybeRefOrGetter<TargetsParam | null | undefined>
export type AnimeParamsSource = MaybeRefOrGetter<AnimationParams>

export interface UseAnimeOptions {
  /**
   * Automatically play when the slide becomes active.
   * @default true
   */
  autoPlay?: boolean
  /**
   * Behavior when leaving the slide.
   * @default 'reset'
   */
  onLeave?: 'reset' | 'reverse' | 'pause' | 'none'
  /**
   * Jump immediately to the final frame in print/export or non-active render contexts.
   * @default true
   */
  printFinal?: boolean
}

export interface AnimeControls {
  play: () => void
  pause: () => void
  restart: () => void
  reverse: () => void
  seek: (time: number) => void
  complete: () => void
  revert: () => void
}

export interface UseAnimeReturn extends AnimeControls {
  animation: ShallowRef<JSAnimation | null>
}

export interface UseAnimeTimelineOptions extends UseAnimeOptions {
  /**
   * Parameters passed to `createTimeline()`.
   */
  timeline?: TimelineParams
  /**
   * Map Slidev click numbers to timeline labels created via `tl.label(name)`.
   *
   * - `string[]`: index `i` maps click `i` to label `clicks[i]`.
   * - `Record<number, string>`: explicit mapping `{ 1: 'step1', 2: 'step2' }`.
   */
  clicks?: string[] | Record<number, string>
}

export interface UseAnimeTimelineReturn extends AnimeControls {
  timeline: ShallowRef<Timeline | null>
}

function createControls(timer: ShallowRef<JSAnimation | Timeline | null>): AnimeControls {
  return {
    play: () => { timer.value?.play() },
    pause: () => { timer.value?.pause() },
    restart: () => { timer.value?.restart() },
    reverse: () => { timer.value?.reverse() },
    seek: (time: number) => { timer.value?.seek(time) },
    complete: () => { timer.value?.complete() },
    revert: () => { timer.value?.revert() },
  }
}

function useSlideAnimeContext() {
  const clicksContext = inject(injectionClicksContext, undefined)
  const thisPage = inject(injectionCurrentPage, undefined)
  const renderContext = inject(injectionRenderContext, undefined)
  const { currentSlideNo, clicks: navClicks, isPrintMode } = useNav()

  const clicks = computed(() => clicksContext?.value.current ?? navClicks.value)
  const isActiveRender = computed(() =>
    Boolean(clicksContext?.value)
    && ['slide', 'presenter'].includes(renderContext?.value ?? ''),
  )
  const isSlideActive = computed(() =>
    thisPage == null || thisPage.value === currentSlideNo.value,
  )

  return {
    clicksContext,
    clicks,
    isPrintMode,
    isActiveRender,
    isSlideActive,
  }
}

function handleLeave(timer: JSAnimation | Timeline, mode: UseAnimeOptions['onLeave']) {
  if (mode === 'reverse') {
    timer.reverse()
  }
  else if (mode === 'pause') {
    timer.pause()
  }
  else if (mode !== 'none') {
    timer.pause()
    timer.seek(0, true)
  }
}

/**
 * Create an Anime.js v4 animation synchronized with Slidev's slide lifecycle and print mode.
 */
export function useAnime(
  target: AnimeTargetSource,
  params: AnimeParamsSource,
  options: UseAnimeOptions = {},
): UseAnimeReturn {
  const {
    autoPlay = true,
    onLeave = 'reset',
    printFinal = true,
  } = options

  const animation = shallowRef<JSAnimation | null>(null)
  const { isPrintMode, isActiveRender, isSlideActive } = useSlideAnimeContext()

  function setup() {
    const resolvedTarget = toValue(target)
    if (!resolvedTarget)
      return

    animation.value?.revert()

    const resolvedParams = toValue(params)
    const isStatic = isPrintMode.value || !isActiveRender.value

    if (isStatic && printFinal) {
      const anim = animate(resolvedTarget, {
        ...resolvedParams,
        delay: 0,
        loop: false,
        autoplay: false,
      })
      anim.seek(anim.duration, true)
      anim.cancel()
      animation.value = anim
      return
    }

    const anim = animate(resolvedTarget, {
      ...resolvedParams,
      autoplay: false,
    })
    animation.value = anim

    if (isSlideActive.value && autoPlay)
      anim.restart()
  }

  onMounted(() => {
    setup()

    watch(
      () => toValue(target),
      (next, prev) => {
        if (next && next !== prev)
          setup()
      },
    )

    watch(isSlideActive, (active, wasActive) => {
      const anim = animation.value
      if (!anim)
        return
      if (isPrintMode.value || !isActiveRender.value)
        return

      if (active) {
        if (autoPlay)
          anim.restart()
      }
      else if (wasActive) {
        handleLeave(anim, onLeave)
      }
    })
  })

  onScopeDispose(() => {
    animation.value?.revert()
    animation.value = null
  })

  return {
    animation,
    ...createControls(animation),
  }
}

function resolveTargetTimeForClick(
  tl: Timeline,
  labelMap: Map<number, string>,
  currentClick: number,
): number {
  let matchedClick = -1
  let matchedLabel: string | undefined
  for (const [step, label] of labelMap.entries()) {
    if (step <= currentClick && step >= matchedClick) {
      matchedClick = step
      matchedLabel = label
    }
  }
  if (matchedLabel !== undefined && matchedLabel in tl.labels)
    return tl.labels[matchedLabel]
  return 0
}

/**
 * Create an Anime.js v4 timeline synchronized with Slidev's slide lifecycle, optional click labels, and print mode.
 */
export function useAnimeTimeline(
  setupTimeline: (timeline: Timeline) => void,
  options: UseAnimeTimelineOptions = {},
): UseAnimeTimelineReturn {
  const {
    autoPlay = true,
    onLeave = 'reset',
    printFinal = true,
    timeline: timelineParams,
    clicks: clicksOption,
  } = options

  const timeline = shallowRef<Timeline | null>(null)
  const { clicksContext, clicks: currentClicks, isPrintMode, isActiveRender, isSlideActive } = useSlideAnimeContext()

  let scrubAnim: JSAnimation | null = null
  let registeredClickId: string | undefined

  const labelMap = clicksOption
    ? new Map(Object.entries(clicksOption).map(([k, label]) => [
        Number(k),
        label,
      ]))
    : null

  if (labelMap && clicksContext?.value) {
    const maxStep = Math.max(0, ...labelMap.keys())
    if (maxStep > 0) {
      const id = `use-anime-timeline-${makeId()}`
      const info = clicksContext.value.calculate(maxStep)
      if (info) {
        clicksContext.value.register(id, info)
        registeredClickId = id
      }
    }
  }

  function scrubTo(tl: Timeline, targetTime: number, instant: boolean) {
    scrubAnim?.cancel()
    scrubAnim = null
    tl.pause()

    if (instant || Math.abs(tl.currentTime - targetTime) < 1) {
      tl.seek(targetTime, true)
      return
    }

    const proxy = { t: tl.currentTime }
    scrubAnim = animate(proxy, {
      t: targetTime,
      duration: Math.abs(targetTime - tl.currentTime),
      ease: 'linear',
      onUpdate: () => {
        tl.seek(proxy.t)
      },
      onComplete: () => {
        tl.seek(targetTime)
      },
    })
  }

  onMounted(() => {
    const tl = createTimeline({
      ...timelineParams,
      autoplay: false,
    })
    setupTimeline(tl)
    timeline.value = tl

    const isStatic = isPrintMode.value || !isActiveRender.value

    if (labelMap) {
      if (isStatic) {
        watch(
          currentClicks,
          (clickCount) => {
            const targetTime = isPrintMode.value
              ? resolveTargetTimeForClick(tl, labelMap, clickCount)
              : tl.duration
            tl.seek(targetTime, true)
            tl.cancel()
          },
          { immediate: true },
        )
        return
      }

      watch(
        [isSlideActive, currentClicks],
        ([active, clickCount], [wasActive]) => {
          if (active) {
            const targetTime = resolveTargetTimeForClick(tl, labelMap, clickCount)
            scrubTo(tl, targetTime, !wasActive && clickCount === 0)
          }
          else if (wasActive) {
            scrubAnim?.cancel()
            scrubAnim = null
            handleLeave(tl, onLeave)
          }
        },
        { immediate: true },
      )
      return
    }

    if (isStatic && printFinal) {
      tl.seek(tl.duration, true)
      tl.cancel()
      return
    }

    watch(
      isSlideActive,
      (active, wasActive) => {
        if (active) {
          if (autoPlay)
            tl.restart()
        }
        else if (wasActive) {
          handleLeave(tl, onLeave)
        }
      },
      { immediate: true },
    )
  })

  onScopeDispose(() => {
    scrubAnim?.cancel()
    scrubAnim = null
    if (registeredClickId)
      clicksContext?.value.unregister(registeredClickId)
    timeline.value?.revert()
    timeline.value = null
  })

  return {
    timeline,
    ...createControls(timeline),
  }
}
