import type { ClicksContext, ClicksInfo } from '@slidev/types'
import type { AnimationParams, JSAnimation } from 'animejs'
import type { App, DirectiveBinding, VNode, WatchStopHandle } from 'vue'
import { useNav } from '@slidev/client'
import { injectionClicksContext, injectionCurrentPage, injectionRenderContext } from '@slidev/client/constants.ts'
import { makeId } from '@slidev/client/logic/utils.ts'
import { resolvedClickMap } from '@slidev/client/modules/v-click.ts'
import { directiveInject } from '@slidev/client/utils.ts'
import { animate } from 'animejs'
import { watch } from 'vue'

export type AnimeVariant = AnimationParams

export interface AnimeDirectiveProps {
  initial?: AnimeVariant
  enter?: AnimeVariant
  leave?: AnimeVariant
  [key: `click-${number}`]: AnimeVariant | undefined
  [key: `click-${number}-${number}`]: AnimeVariant | undefined
}

const ANIME_OPTION_KEYS = new Set([
  'duration',
  'delay',
  'ease',
  'loop',
  'loopDelay',
  'alternate',
  'reversed',
  'autoplay',
  'frameRate',
  'playbackRate',
  'playbackEase',
  'composition',
  'modifier',
  'onBegin',
  'onBeforeUpdate',
  'onUpdate',
  'onRender',
  'onLoop',
  'onPause',
  'onComplete',
])

const BASELINE_DEFAULTS: Record<string, number> = {
  x: 0,
  y: 0,
  z: 0,
  translateX: 0,
  translateY: 0,
  translateZ: 0,
  rotate: 0,
  rotateX: 0,
  rotateY: 0,
  rotateZ: 0,
  skew: 0,
  skewX: 0,
  skewY: 0,
  scale: 1,
  scaleX: 1,
  scaleY: 1,
  scaleZ: 1,
  opacity: 1,
}

interface ExtractedClickVariant {
  suffix: string
  at: number | [number, number]
  variant: Record<string, unknown>
}

interface ExtractedAnimeProps {
  initial?: Record<string, unknown>
  enter?: Record<string, unknown>
  leave?: Record<string, unknown>
  clicks: ExtractedClickVariant[]
}

interface AnimeElementState {
  activeAnim: JSAnimation | null
  watchStopHandle?: WatchStopHandle
  clicksContext?: ClicksContext
  registeredClickIds: string[]
}

const extractedPropsMap = new WeakMap<Element, ExtractedAnimeProps>()
const elementStateMap = new WeakMap<Element, AnimeElementState>()

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isFromToTuple(value: unknown): value is [number | string, number | string] {
  return Array.isArray(value)
    && value.length === 2
    && (typeof value[0] === 'number' || typeof value[0] === 'string')
    && (typeof value[1] === 'number' || typeof value[1] === 'string')
}

function resolveFinalValue(value: unknown): unknown {
  if (isFromToTuple(value))
    return value[1]
  if (isPlainObject(value) && 'to' in value)
    return value.to
  return value
}

function extractInitialFromVariant(variant: Record<string, unknown> | undefined): Record<string, unknown> | undefined {
  if (!variant)
    return undefined
  const inferred: Record<string, unknown> = {}
  let hasAny = false
  for (const [key, value] of Object.entries(variant)) {
    if (ANIME_OPTION_KEYS.has(key))
      continue
    if (isFromToTuple(value)) {
      inferred[key] = value[0]
      hasAny = true
    }
    else if (isPlainObject(value) && 'from' in value) {
      inferred[key] = value.from
      hasAny = true
    }
  }
  return hasAny ? inferred : undefined
}

function hasAnimatableProps(params: Record<string, unknown> | undefined): boolean {
  if (!params)
    return false
  for (const key of Object.keys(params)) {
    if (!ANIME_OPTION_KEYS.has(key))
      return true
  }
  return false
}

function extractAnimeProps(node: VNode): ExtractedAnimeProps {
  const props = node.props
  const clicks: ExtractedClickVariant[] = []
  let initial: Record<string, unknown> | undefined
  let enter: Record<string, unknown> | undefined
  let leave: Record<string, unknown> | undefined

  if (props) {
    if (isPlainObject(props.initial))
      initial = { ...props.initial }
    if (isPlainObject(props.enter))
      enter = { ...props.enter }
    if (isPlainObject(props.leave))
      leave = { ...props.leave }

    delete props.initial
    delete props.enter
    delete props.leave

    for (const key of Object.keys(props)) {
      if (key.startsWith('click-')) {
        const suffix = key.slice(6)
        const at = suffix.includes('-')
          ? suffix.split('-').map(Number) as [number, number]
          : +suffix
        if (isPlainObject(props[key])) {
          clicks.push({
            suffix,
            at,
            variant: { ...props[key] },
          })
        }
        delete props[key]
      }
    }
  }

  clicks.sort((a, b) => (Array.isArray(a.at)
    ? a.at[0]
    : a.at) - (Array.isArray(b.at)
    ? b.at[0]
    : b.at))

  return { initial, enter, leave, clicks }
}

function computeClickBaselines(
  clicks: ExtractedClickVariant[],
  variantInitial: Record<string, unknown> | undefined,
  variantEnter: Record<string, unknown> | undefined,
): Record<string, unknown> {
  const baselines: Record<string, unknown> = {}
  for (const { variant } of clicks) {
    for (const key of Object.keys(variant)) {
      if (ANIME_OPTION_KEYS.has(key))
        continue
      if (variantInitial && key in variantInitial)
        continue
      if (variantEnter && key in variantEnter)
        continue
      if (key in BASELINE_DEFAULTS)
        baselines[key] = BASELINE_DEFAULTS[key]
    }
  }
  return baselines
}

function mergeLayers(
  layers: (Record<string, unknown> | undefined)[],
  baselines: Record<string, unknown>,
): Record<string, unknown> {
  const nonEmpty = layers.filter((l): l is Record<string, unknown> => Boolean(l && Object.keys(l).length))
  if (!nonEmpty.length)
    return {}

  const result: Record<string, unknown> = { ...baselines }
  for (let i = 0; i < nonEmpty.length - 1; i++) {
    for (const [key, value] of Object.entries(nonEmpty[i])) {
      if (!ANIME_OPTION_KEYS.has(key))
        result[key] = resolveFinalValue(value)
    }
  }
  const activeLayer = nonEmpty[nonEmpty.length - 1]
  Object.assign(result, activeLayer)
  return result
}

function runAnime(
  el: HTMLElement | SVGElement,
  state: AnimeElementState,
  params: Record<string, unknown> | undefined,
  instant: boolean,
) {
  if (!hasAnimatableProps(params))
    return

  state.activeAnim?.cancel()

  if (instant) {
    const anim = animate(el, {
      ...params,
      delay: 0,
      loop: false,
      autoplay: false,
    } as AnimationParams)
    anim.seek(anim.duration, true)
    anim.cancel()
    state.activeAnim = anim
  }
  else {
    state.activeAnim = animate(el, params as AnimationParams)
  }
}

export function createVAnimeDirective() {
  return {
    install(app: App) {
      app.directive<HTMLElement | SVGElement, AnimeVariant | undefined>('anime', {
        // @ts-expect-error extra prop
        name: 'v-anime',
        created(el, _binding, node) {
          extractedPropsMap.set(el, extractAnimeProps(node))
        },
        mounted(el, binding: DirectiveBinding<AnimeVariant | undefined>, node) {
          const extracted = extractedPropsMap.get(el) ?? extractAnimeProps(node)
          extractedPropsMap.delete(el)

          const clicksContext = directiveInject(binding, injectionClicksContext)
          const thisPage = directiveInject(binding, injectionCurrentPage)
          const renderContext = directiveInject(binding, injectionRenderContext)
          const { currentPage, clicks: currentClicks, isPrintMode } = useNav()

          const bindingVariant = isPlainObject(binding.value)
            ? { ...binding.value }
            : undefined
          const variantEnter = bindingVariant || extracted.enter
            ? {
                ...bindingVariant,
                ...extracted.enter,
              }
            : undefined
          const variantInitial = extracted.initial ?? extractInitialFromVariant(variantEnter)
          const variantLeave = extracted.leave

          const idPrefix = `v-anime-${makeId()}-`
          const registeredClickIds: string[] = []
          const clicks: {
            variant: Record<string, unknown>
            info: ClicksInfo | null | undefined
          }[] = []

          for (const item of extracted.clicks) {
            const info = clicksContext?.value.calculate(item.at)
            if (info && clicksContext?.value) {
              const id = idPrefix + item.suffix
              clicksContext.value.register(id, info)
              registeredClickIds.push(id)
            }
            clicks.push({
              variant: item.variant,
              info,
            })
          }

          const baselines = computeClickBaselines(extracted.clicks, variantInitial, variantEnter)

          const state: AnimeElementState = {
            activeAnim: null,
            clicksContext: clicksContext?.value,
            registeredClickIds,
          }
          elementStateMap.set(el, state)

          if (variantInitial)
            runAnime(el, state, variantInitial, true)

          state.watchStopHandle = watch(
            [
              thisPage,
              currentPage,
              currentClicks,
              () => clicksContext?.value.current,
              isPrintMode,
            ].filter(Boolean),
            () => {
              const visibility = resolvedClickMap.get(el)?.visibilityState.value ?? 'shown'
              const isActiveRender = Boolean(clicksContext?.value) && ['slide', 'presenter'].includes(renderContext?.value ?? '')

              if (!isActiveRender) {
                const finalParams = mergeLayers([
                  variantInitial,
                  variantEnter,
                  ...clicks.map(c => c.variant),
                ], baselines)
                runAnime(el, state, finalParams, true)
                return
              }

              if (isPrintMode.value || thisPage?.value === currentPage.value) {
                if (visibility === 'shown') {
                  const activeClickVariants = clicks
                    .filter(({ info }) => !info || info.isActive.value)
                    .map(({ variant }) => variant)
                  const targetParams = mergeLayers([variantInitial, variantEnter, ...activeClickVariants], baselines)
                  runAnime(el, state, targetParams, isPrintMode.value)
                }
                else {
                  const target = visibility === 'before'
                    ? variantInitial
                    : (variantLeave ?? variantInitial)
                  runAnime(el, state, target, isPrintMode.value)
                }
              }
              else {
                const isBeforeSlide = (thisPage?.value ?? -1) > currentPage.value
                const target = isBeforeSlide
                  ? variantInitial
                  : variantLeave
                runAnime(el, state, target, false)
              }
            },
            {
              immediate: true,
            },
          )
        },
        unmounted(el) {
          extractedPropsMap.delete(el)
          const state = elementStateMap.get(el)
          if (!state)
            return
          state.watchStopHandle?.()
          for (const id of state.registeredClickIds)
            state.clicksContext?.unregister(id)
          state.activeAnim?.revert()
          elementStateMap.delete(el)
        },
      })
    },
  }
}
